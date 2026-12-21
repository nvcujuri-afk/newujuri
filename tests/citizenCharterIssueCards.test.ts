import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyCitizenCharterNotes,
  type CitizenCharterNotes,
} from '../src/data/citizenCharter';
import {
  getVisibleCitizenCharterNotes,
  hasVisibleText,
} from '../src/components/CitizenCharterMonitoringView';

test('empty and whitespace-only issue fields produce no card details', () => {
  const empty = createEmptyCitizenCharterNotes();
  assert.equal(hasVisibleText(null), false);
  assert.equal(hasVisibleText(undefined), false);
  assert.equal(hasVisibleText(''), false);
  assert.equal(hasVisibleText('   \n\t'), false);
  assert.deepEqual(getVisibleCitizenCharterNotes(empty), []);

  const whitespaceOnly: CitizenCharterNotes = {
    ...empty,
    mainProblems: '   ',
    obstacles: '\n',
    suggestions: '\t',
  };
  assert.deepEqual(getVisibleCitizenCharterNotes(whitespaceOnly), []);
});

test('card details include only fields that contain real text', () => {
  const notes: CitizenCharterNotes = {
    ...createEmptyCitizenCharterNotes(),
    mainProblems: '  फोहोर व्यवस्था।  ',
    obstacles: ' ',
    monitorComment: '  कर्मचारी अनुपस्थित। ',
  };
  assert.deepEqual(getVisibleCitizenCharterNotes(notes), [
    { label: 'मुख्य समस्या', value: 'फोहोर व्यवस्था।' },
    { label: 'अनुगमनकर्ता टिप्पणी/निष्कर्ष', value: 'कर्मचारी अनुपस्थित।' },
  ]);
});

test('combined monitor comment and conclusion preserves available detail only', () => {
  const notes: CitizenCharterNotes = {
    ...createEmptyCitizenCharterNotes(),
    monitorComment: 'टिप्पणी',
    conclusion: '  ',
  };
  assert.deepEqual(getVisibleCitizenCharterNotes(notes), [
    { label: 'अनुगमनकर्ता टिप्पणी/निष्कर्ष', value: 'टिप्पणी' },
  ]);
});
