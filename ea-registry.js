// =====================================================
// Skill helpers shared with the Mistakes book and the Cambridge IELTS page.
// reading.js and listening.js register their own marking and labels here,
// writing.js and speaking.js register how to open a task.
// =====================================================
export const skills = {};
export function registerSkill(name, api) {
  skills[name] = { ...(skills[name] || {}), ...api };
}
