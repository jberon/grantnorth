import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_SECTION_LENGTH, canAppendSuggestion, checklistEditStatus } from '../src/lib/draft-safety';

test('AI append includes its separator and never creates an unsavable section', () => {
  assert.equal(canAppendSuggestion('', 'x'.repeat(MAX_SECTION_LENGTH)), true);
  assert.equal(canAppendSuggestion('x'.repeat(MAX_SECTION_LENGTH - 3), 'y'), true);
  assert.equal(canAppendSuggestion('x'.repeat(MAX_SECTION_LENGTH - 2), 'y'), false);
  assert.equal(canAppendSuggestion('x'.repeat(MAX_SECTION_LENGTH), 'new text'), false);
});

test('checklist rename notices changed and deleted items without overwriting them', () => {
  const current = [{ id: 'one', title: 'Saved by another editor' }];
  assert.equal(checklistEditStatus(current, 'one', 'Original title', 'My pending title'), 'conflict');
  assert.equal(checklistEditStatus(current, 'one', 'Saved by another editor', 'My pending title'), 'ready');
  assert.equal(checklistEditStatus(current, 'one', 'Original title', ' Saved by another editor '), 'ready');
  assert.equal(checklistEditStatus([], 'one', 'Original title', 'My pending title'), 'missing');
  assert.equal(checklistEditStatus(current, 'other', 'Original title', 'My pending title'), 'missing');
});
