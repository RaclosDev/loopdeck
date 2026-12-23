/** El día de estudio cambia a las 4:00, igual que en el servidor (StudyDay). */
export const STUDY_DAY_START_HOUR = 4;

/** Cuándo empezó el día de estudio en el que cae `now`, en la hora de este dispositivo. */
export function studyDayStart(now: Date): Date {
  const start = new Date(now);
  if (now.getHours() < STUDY_DAY_START_HOUR) start.setDate(start.getDate() - 1);
  start.setHours(STUDY_DAY_START_HOUR, 0, 0, 0);
  return start;
}
