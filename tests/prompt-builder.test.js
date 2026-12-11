import assert from 'node:assert/strict';
import test from 'node:test';
import { promptBuilder } from '../src/shared/prompt-builder.ts';
import { questionTypes } from '../src/content/question-types.ts';

test('treats code completion as programming and includes only supported config fields', () => {
  const question = {
    id: 'completion-1',
    type: 'CODE_COMPLETION',
    title: '矩形类的设计',
    prompt: '设计 Rectangle 类。',
    content: 'class Rectangle { /* 请在这里填写答案 */ }',
    apiData: {
      compiler: 'JAVAC',
      problemConfig: {
        codeCompletionProblemConfig: {
          timeLimit: 400,
          memoryLimit: 65536,
          codeSizeLimit: 16,
          exampleTestDatas: [{ input: '3.14 2.78', output: '8.73\\n11.84' }],
          cases: { hidden: { isPublic: false } }
        }
      }
    }
  };
  const input = promptBuilder.buildInput('代码补全测试', [question], 'set-1', 'Java');
  const payload = JSON.parse(input.split('\n').slice(1).join('\n'));

  assert.equal(questionTypes.labels.CODE_COMPLETION, '代码补全题');
  assert.equal(questionTypes.isProgramming(question), true);
  assert.match(promptBuilder.systemPrompt, /CODE_COMPLETION（代码补全题）/);
  assert.equal(payload.questions[0].programmingLanguage, 'Java');
  assert.equal(payload.questions[0].compiler, 'JAVAC');
  assert.deepEqual(payload.questions[0].programmingConfig, {
    timeLimit: 400,
    memoryLimit: 65536,
    codeSizeLimit: 16,
    exampleTestDatas: [{ input: '3.14 2.78', output: '8.73\\n11.84' }]
  });
  assert.equal('cases' in payload.questions[0].programmingConfig, false);
});
