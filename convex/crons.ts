import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons = cronJobs();
crons.daily("morning summary Seoul", { hourUTC: 23, minuteUTC: 0 }, internal.push.dailySummaries, { slot: "08:00" });
crons.daily("evening summary Seoul", { hourUTC: 12, minuteUTC: 0 }, internal.push.dailySummaries, { slot: "21:00" });
export default crons;