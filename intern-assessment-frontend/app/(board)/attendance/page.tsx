"use client";
import { useBoard } from "@/lib/store";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";
import { MyAttendance, TeamAttendance } from "@/components/attendance";

export default function AttendancePage() {
  const admin = useBoard(s => s.session?.role === "admin");
  const tab = useBoard(s => s.tab);
  return <><h1>Attendance</h1><Tabs value={admin ? tab : "mine"} onValueChange={useBoard.getState().selectTab}>
    <TabsList aria-label="Attendance views" className="mb-5 inline-flex rounded-lg bg-stone-200 p-1">
      <TabsTrigger className="tab" value="mine">My Attendance</TabsTrigger>
      {admin && <TabsTrigger className="tab" value="team">Team</TabsTrigger>}
    </TabsList>
    <TabsContent value="mine"><MyAttendance /></TabsContent>
    {admin && <TabsContent value="team"><TeamAttendance /></TabsContent>}
  </Tabs></>;
}
