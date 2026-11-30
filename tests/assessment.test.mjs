import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeAssessment,
  startAssessment,
  answerAssessment,
  nextAssessment,
  assessmentGrade,
  assessmentView,
} from '../docs/digestive/assessment.js';

test('assessment has an explicit start and cannot answer or advance before it', () => {
  const state = makeAssessment();
  assert.equal(state.status, 'ready');
  assert.equal(answerAssessment(state, 'liver'), null);
  assert.equal(nextAssessment(state), false);
  assert.equal(assessmentView(state).primary, 'Start assessment');
});
test('assessment covers each organ exactly once and cannot skip an unanswered question', () => {
  const state = makeAssessment();
  startAssessment(state, () => 0.4);
  assert.equal(new Set(state.order).size, 10);
  assert.equal(nextAssessment(state), false);
  assert.equal(assessmentView(state).canAdvance, false);
});
test('only the first valid answer counts, including when it is wrong', () => {
  const state = makeAssessment();
  startAssessment(state, () => 0.4);
  const target = state.order[0],
    wrong = state.order.find((id) => id !== target);
  assert.equal(answerAssessment(state, 'invalid'), null);
  assert.equal(answerAssessment(state, wrong).correct, false);
  assert.equal(answerAssessment(state, target), null);
  assert.equal(state.answers.length, 1);
  assert.equal(assessmentView(state).canAdvance, true);
  assert.equal(nextAssessment(state), true);
  assert.equal(state.index, 1);
});
for (const correct of [0, 7, 10])
  test(`${correct} correct responses produce the exact final grade`, () => {
    const state = makeAssessment();
    startAssessment(state, () => 0.4);
    for (let i = 0; i < 10; i++) {
      const target = state.order[state.index],
        answer = i < correct ? target : state.order.find((id) => id !== target);
      answerAssessment(state, answer);
      assert.equal(nextAssessment(state), true);
    }
    assert.equal(state.status, 'complete');
    assert.equal(assessmentGrade(state).grade, correct);
    assert.equal(assessmentGrade(state).percentage, correct * 10);
    assert.match(assessmentView(state).heading, new RegExp(`Grade: ${correct} / 10`));
    assert.equal(nextAssessment(state), false);
    assert.equal(answerAssessment(state, 'mouth'), null);
    startAssessment(state, () => 0.5);
    assert.equal(state.status, 'question');
    assert.equal(state.answers.length, 0);
  });
