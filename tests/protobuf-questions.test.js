import test from 'node:test';
import assert from 'node:assert/strict';
import { extractProtobufQuestions } from '../src/content/extraction/protobuf-questions.ts';

function lengthDelimitedField(fieldNumber, text) {
  const value = new TextEncoder().encode(text);
  return new Uint8Array([(fieldNumber << 3) | 2, value.length, ...value]);
}

test('extracts a question and labeled choices from a Protobuf payload', () => {
  const type = lengthDelimitedField(1, 'MULTIPLE_CHOICE');
  const content = lengthDelimitedField(2, 'Choose one.\nA. First\nB. Second');
  const bytes = new Uint8Array([...type, ...content]);

  const [question] = extractProtobufQuestions(bytes);

  assert.equal(question.type, 'MULTIPLE_CHOICE');
  assert.equal(question.prompt, 'Choose one.');
  assert.deepEqual(question.options, ['First', 'Second']);
});
