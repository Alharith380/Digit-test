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

  async task(ownerId: number, id: number) {
    const task = await this.tasks.findOneBy({ id, project: { ownerId } });
    if (!task) throw new NotFoundException('Task unavailable');
    return task;
  }

  async listProjects(ownerId: number) {
    const projects = await this.projects.findBy({ ownerId });
    const result = [];
    for (const project of projects) {
      const tasks = await this.tasks.findBy({ projectId: project.id });
      result.push({ ...project, taskCount: tasks.length });
    }
    return result;
  }

  createProject(ownerId: number, dto: ProjectInput) {
    return this.projects.save({ ownerId, ...dto });
  }

  async updateProject(ownerId: number, id: number, dto: ProjectInput) {
    return this.projects.save(Object.assign(await this.project(ownerId, id), dto));
  }

  async deleteProject(ownerId: number, id: number) {
    await this.projects.remove(await this.project(ownerId, id));
  }

  async createTask(ownerId: number, dto: TaskInput) {
    await this.project(ownerId, dto.projectId);
    if (dto.status !== undefined && dto.status !== 'todo') {
      throw new ConflictException('Tasks must start in todo');
    }
    await this.validateAssignee(dto.assigneeId);
    return this.tasks.save({ ...dto, status: 'todo' });
  }

  async updateTask(ownerId: number, id: number, dto: TaskPatch) {
    const task = await this.task(ownerId, id);
    if (dto.status !== undefined && dto.status !== task.status &&
        !adjacentStatus(task.status, dto.status)) {
      throw new ConflictException('Invalid status transition');
    }
    await this.validateAssignee(dto.assigneeId);
    return this.tasks.save(Object.assign(task, dto));
  }

  async deleteTask(ownerId: number, id: number) {
    await this.tasks.remove(await this.task(ownerId, id));
  }

  async listTasks(ownerId: number, query: PageQuery, projectId?: number) {
    if (projectId !== undefined) await this.project(ownerId, projectId);
    const qb = this.tasks.createQueryBuilder('t')
      .innerJoin('t.project', 'p')
      .where('p.ownerId = :ownerId', { ownerId });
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
