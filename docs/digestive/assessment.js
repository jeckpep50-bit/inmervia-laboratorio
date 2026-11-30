import { ORGANS, BY_ID } from './content.js';

export function makeAssessment() {
  return { status: 'ready', order: [], index: 0, answers: [], hintUsed: false };
}
export function startAssessment(state, random = Math.random) {
  const order = ORGANS.map((organ) => organ.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  Object.assign(state, { status: 'question', order, index: 0, answers: [], hintUsed: false });
}
export function answerAssessment(state, organId) {
  if (state.status !== 'question' || !BY_ID[organId]) return null;
  const target = state.order[state.index];
  const result = {
    target,
    selected: organId,
    correct: target === organId,
    hintUsed: state.hintUsed,
  };
  state.answers.push(result);
  state.status = 'answered';
  return result;
}
export function nextAssessment(state) {
  if (state.status !== 'answered') return false;
  if (state.index === state.order.length - 1) state.status = 'complete';
  else {
    state.index++;
    state.status = 'question';
    state.hintUsed = false;
  }
  return true;
}
export function assessmentGrade(state) {
  const correct = state.answers.filter((answer) => answer.correct).length;
  const total = ORGANS.length;
  return {
    correct,
    total,
    grade: (correct * 10) / total,
    percentage: Math.round((correct * 100) / total),
    hints: state.answers.filter((answer) => answer.hintUsed).length,
  };
}
export function assessmentView(state) {
  if (state.status === 'ready')
    return {
      kicker: 'ASSESSMENT · 10 QUESTIONS',
      heading: 'Ready to begin?',
      body: 'Find each organ by its English name. Your first selection counts. Each correct answer earns 1 point. Final grade: /10.',
      primary: 'Start assessment',
      canAdvance: true,
      canHint: false,
      positive: false,
    };
  if (state.status === 'complete') {
    const result = assessmentGrade(state);
    return {
      kicker: 'ASSESSMENT COMPLETE',
      heading: `Grade: ${result.grade} / 10`,
      body: `${result.correct} of ${result.total} correct · ${result.percentage}%. Hints used: ${result.hints}. Start again for a new assessment.`,
      primary: 'Start again',
      canAdvance: true,
      canHint: false,
      positive: true,
    };
  }
  const target = BY_ID[state.order[state.index]],
    answered = state.status === 'answered';
  const answer = state.answers[state.index];
  return {
    kicker: `QUESTION ${state.index + 1} / ${state.order.length}`,
    heading: answered
      ? answer.correct
        ? `Correct! ${target.name}`
        : `Answer: ${target.name}`
      : `Find the ${target.name.toLowerCase()}`,
    body: answered
      ? answer.correct
        ? target.function
        : `You selected ${BY_ID[answer.selected].name}. ${target.function}`
      : state.hintUsed
        ? target.hint
        : 'Point to an organ, or hold it, then press the trigger. One answer per question.',
    primary: state.index === state.order.length - 1 ? 'Finish assessment' : 'Next question',
    canAdvance: answered,
    canHint: !answered,
    positive: !!answer?.correct,
  };
}
