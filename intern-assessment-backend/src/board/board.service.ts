import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project, Task, User } from '../db/entities';
import { PageQuery, ProjectInput, TaskInput, TaskPatch } from './board.dto';

function escapeLike(value: string) {
  return value.replace(/[!%_]/g, char => '!' + char);
}

const STATUS_FLOW = ['todo', 'in_progress', 'done'];

function adjacentStatus(from: string, to: string) {
  const fromIndex = STATUS_FLOW.indexOf(from);
  const toIndex = STATUS_FLOW.indexOf(to);
  return fromIndex !== -1 && toIndex !== -1 && Math.abs(toIndex - fromIndex) <= 1;
}

@Injectable()
export class BoardService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  private async validateAssignee(assigneeId: number | null | undefined) {
    if (assigneeId === undefined || assigneeId === null) return;
    if (!(await this.users.existsBy({ id: assigneeId }))) {
      throw new BadRequestException('Assignee not found');
    }
  }

  async project(ownerId: number, id: number) {
    const project = await this.projects.findOneBy({ id, ownerId });
    if (!project) throw new NotFoundException('Project unavailable');
    return project;
  }

  // Read policy: owners see everything they own; employees see projects containing
  // at least one task assigned to them, and only the tasks assigned to them.
  async readableProject(userId: number, id: number) {
    const project = await this.projects.createQueryBuilder('p')
      .where('p.id = :id', { id })
      .andWhere(qb => {
        const assigned = qb.subQuery().select('1').from(Task, 't')
          .where('t.projectId = p.id AND t.assigneeId = :userId').getQuery();
        return `(p.ownerId = :userId OR EXISTS ${assigned})`;
      }, { userId }).getOne();
    if (!project) throw new NotFoundException('Project unavailable');
    return project;
  }

  async task(ownerId: number, id: number) {
    const task = await this.tasks.findOneBy({ id, project: { ownerId } });
    if (!task) throw new NotFoundException('Task unavailable');
    return task;
  }

  async readableTask(userId: number, id: number) {
    const task = await this.tasks.createQueryBuilder('t')
      .innerJoinAndSelect('t.project', 'p')
      .where('t.id = :id', { id })
      .andWhere('(p.ownerId = :userId OR t.assigneeId = :userId)', { userId })
      .getOne();
    if (!task) throw new NotFoundException('Task unavailable');
    return task;
  }

  private ensureWritable(project: Project) {
    if (project.archivedAt) throw new ConflictException('Project is archived');
  }

  private async taskProject(ownerId: number, projectId: number) {
    const project = await this.projects.findOneBy({ id: projectId, ownerId });
    if (!project) throw new NotFoundException('Project unavailable');
    return project;
  }

  async listProjects(userId: number, archived = false) {
    const rows = await this.projects.createQueryBuilder('p')
      .leftJoin(Task, 't', 't.projectId = p.id')
      .select('p.id', 'id')
      .addSelect('p.name', 'name')
      .addSelect('p.ownerId', 'ownerId')
      .addSelect('p.archivedAt', 'archivedAt')
      .addSelect('SUM(CASE WHEN p.ownerId = :userId OR t.assigneeId = :userId THEN 1 ELSE 0 END)', 'taskCount')
      .where(qb => {
        const assigned = qb.subQuery().select('1').from(Task, 'other')
          .where('other.projectId = p.id AND other.assigneeId = :userId').getQuery();
        return `(p.ownerId = :userId OR EXISTS ${assigned})`;
      }, { userId })
      .andWhere(archived ? 'p.archivedAt IS NOT NULL' : 'p.archivedAt IS NULL')
      .groupBy('p.id')
      .orderBy('p.id', 'ASC')
      .getRawMany();
    return rows.map(row => ({
      id: Number(row.id),
      name: row.name,
      ownerId: Number(row.ownerId),
      archivedAt: row.archivedAt ? new Date(row.archivedAt) : null,
      taskCount: Number(row.taskCount),
    }));
  }

  createProject(ownerId: number, dto: ProjectInput) {
    return this.projects.save({ ownerId, ...dto });
  }

  async updateProject(ownerId: number, id: number, dto: ProjectInput) {
    const project = await this.project(ownerId, id);
    this.ensureWritable(project);
    return this.projects.save(Object.assign(project, dto));
  }

  async deleteProject(ownerId: number, id: number) {
    const project = await this.project(ownerId, id);
    this.ensureWritable(project);
    await this.projects.remove(project);
  }

  async archiveProject(ownerId: number, id: number) {
    await this.projects.createQueryBuilder()
      .update(Project)
      .set({ archivedAt: () => 'COALESCE("archivedAt", CURRENT_TIMESTAMP)' })
      .where('id = :id AND "ownerId" = :ownerId', { id, ownerId })
      .execute();
    return this.project(ownerId, id);
  }

  async unarchiveProject(ownerId: number, id: number) {
    await this.projects.createQueryBuilder()
      .update(Project)
      .set({ archivedAt: null })
      .where('id = :id AND "ownerId" = :ownerId', { id, ownerId })
      .execute();
    return this.project(ownerId, id);
  }

  async createTask(ownerId: number, dto: TaskInput) {
    const project = await this.project(ownerId, dto.projectId);
    this.ensureWritable(project);
    if (dto.status !== undefined && dto.status !== 'todo') {
      throw new ConflictException('Tasks must start in todo');
    }
    await this.validateAssignee(dto.assigneeId);
    return this.tasks.save({ ...dto, status: 'todo' });
  }

  async updateTask(ownerId: number, id: number, dto: TaskPatch) {
    const task = await this.task(ownerId, id);
    this.ensureWritable(await this.taskProject(ownerId, task.projectId));
    if (dto.status !== undefined && dto.status !== task.status &&
        !adjacentStatus(task.status, dto.status)) {
      throw new ConflictException('Invalid status transition');
    }
    await this.validateAssignee(dto.assigneeId);
    return this.tasks.save(Object.assign(task, dto));
  }

  async deleteTask(ownerId: number, id: number) {
    const task = await this.task(ownerId, id);
    this.ensureWritable(await this.taskProject(ownerId, task.projectId));
    await this.tasks.remove(task);
  }

  async listTasks(userId: number, query: PageQuery, projectId?: number) {
    if (projectId !== undefined) await this.readableProject(userId, projectId);
    const qb = this.tasks.createQueryBuilder('t')
      .innerJoin('t.project', 'p')
      .where('(p.ownerId = :userId OR t.assigneeId = :userId)', { userId });
    if (projectId !== undefined) qb.andWhere('t.projectId = :projectId', { projectId });
    if (query.status) qb.andWhere('t.status = :status', { status: query.status });
    if (query.search) {
      qb.andWhere("t.title ILIKE :term ESCAPE '!'", { term: `%${escapeLike(query.search)}%` });
    }
    const [items, total] = await qb.orderBy('t.id', 'ASC')
      .skip((query.page - 1) * query.limit).take(query.limit).getManyAndCount();
    return { items, total, page: query.page, limit: query.limit };
  }
}
