import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mergeQuestionBanks,
  randomQuestionSet,
  shuffleQuestions
} from '../src/features/common/practice-data.ts'
import {
  parsePintiaAnswerFile,
  parsePintiaQuestionBank
} from '../src/features/import/adapters/pintia.ts'

function parseQuestionBank(input) {
  const parsed = parsePintiaQuestionBank(input)
  return { ...parsed.bank, problemSetId: parsed.problemSetId }
}

function parseAnswerFile(input, expectedProblemSetId) {
  return parsePintiaAnswerFile(input, expectedProblemSetId).answers
}

const bankFixture = {
  title: '示例题集',
  problemSetId: 'set-1',
  summaries: { MULTIPLE_CHOICE: { total: 2, totalScore: 4 } },
  questions: [
    { id: 'q-1', number: 1, type: 'MULTIPLE_CHOICE', prompt: '第一题', score: 2, options: ['甲', '乙'] },
    { id: 'q-2', number: 2, type: 'MULTIPLE_CHOICE', content: '第二题' }
  ]
}

test('parses the exported bank shape and reads summary score', () => {
  const bank = parseQuestionBank(bankFixture)
  assert.equal(bank.title, '示例题集')
  assert.equal(bank.problemSetId, 'set-1')
  assert.equal(bank.questions[1].text, '第二题')
  assert.equal(bank.totalScore, 4)
})

test('builds a normalized Pintia source link from the exported ID', () => {
  const bank = parseQuestionBank({
    problemSetId: 'set-1',
    source: 'https://www.pintia.cn/problem-sets/set-1/problems/problem-1',
    questions: [{
      type: 'SUBJECTIVE',
      content: '题目',
      apiData: { problemSetId: 'set-1', problemId: 'problem-1' }
    }]
  })
  assert.equal(bank.questions[0].sourceUrl, 'https://www.pintia.cn/problem-sets/set-1')
  assert.equal(bank.questions[0].sourceNumber, 1)
})

test('preserves a safe original-set link from another platform', () => {
  const bank = parseQuestionBank({
    problemSetId: 'course-42',
    source: 'https://mooc1.chaoxing.com/work/view?id=42',
    questions: [{
      number: 17,
      type: 'SINGLE_CHOICE',
      content: '题目',
      options: ['甲', '乙']
    }]
  })
  assert.equal(bank.questions[0].sourceUrl, 'https://mooc1.chaoxing.com/work/view?id=42')
  assert.equal(bank.questions[0].sourceNumber, 17)
})

test('ignores unsafe original-set links', () => {
  const bank = parseQuestionBank({
    source: 'http://example.test/work/42',
    questions: [{ type: 'SUBJECTIVE', content: '题目' }]
  })
  assert.equal(bank.questions[0].sourceUrl, null)
})

test('preserves Markdown image syntax and only accepts HTTPS image fields', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'SUBJECTIVE',
      content: '查看图片 ![结构图](~/image.png)',
      images: [{ url: 'https://images.ptausercontent.com/image.png' }, { url: 'javascript:alert(1)' }]
    }]
  })
  assert.equal(bank.questions[0].text, '查看图片 ![结构图](https://images.ptausercontent.com/image.png)')
  assert.deepEqual(bank.questions[0].imageUrls, [])
})

test('keeps Markdown and derives the number of fill-in blanks', () => {
  const bank = parseQuestionBank({
    questions: [
      {
        type: 'FILL_IN_THE_BLANK',
        prompt: '使用 `COUNT(*)` 统计记录数：@[](2)',
        options: []
      },
      {
        type: 'FILL_IN_THE_BLANK',
        prompt: '填空位置：________、________'
      }
    ]
  })
  assert.equal(bank.questions[0].text, '使用 `COUNT(*)` 统计记录数：')
  assert.equal(bank.questions[0].blankCount, 2)
  assert.equal(bank.questions[1].blankCount, 2)
})

test('turns ordinary fill-in underline runs into inline blank markers', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK',
      content: '图书（书号，书名，作者，____，____）'
    }]
  })

  assert.equal(bank.questions[0].blankCount, 2)
  assert.equal(bank.questions[0].text, '图书（书号，书名，作者，\uE0000\uE001，\uE0001\uE001）')
})

test('places configured fill-in blanks at their stem offsets and removes the trailing blank hint', () => {
  const text = '请填写：\nALTER TABLE course ADD ;\n\n填空位置：________、________'
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK',
      content: text,
      apiData: {
        problemConfig: {
          fillInTheBlankProblemConfig: {
            blanks: [{ index: 23 }, { index: 28 }]
          }
        }
      }
    }]
  })

  assert.equal(bank.questions[0].blankCount, 2)
  assert.equal(bank.questions[0].text, '请填写：\nALTER TABLE course\uE0000\uE001 ADD \uE0001\uE001;')
})

test('prefers formatted question content when prompt is flattened', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'MULTIPLE_CHOICE',
      prompt: '创建表： ``` CREATE TABLE sample(id INT) ```',
      content: '创建表：\n\n```sql\nCREATE TABLE sample(id INT);\n```',
      options: ['A', 'B']
    }]
  })
  assert.equal(bank.questions[0].text, '创建表：\n\n```sql\nCREATE TABLE sample(id INT);\n```')
})

test('skips sample stems and uses a real API description or title', () => {
  const bank = parseQuestionBank({
    questions: [
      {
        type: 'TRUE_OR_FALSE',
        content: '这是一个判断题的样例。答案为T，分值为5分。',
        prompt: '这是一个判断题的样例。答案为T，分值为5分。',
        title: '真实题干',
        apiData: { description: ' 真实题干 ' }
      },
      {
        type: 'MULTIPLE_CHOICE',
        content: '这是一个单选题的样例。答案为C，分值为2分。',
        prompt: '这是一个单选题的样例。答案为C，分值为2分。',
        title: '标题题干'
      }
    ]
  })

  assert.deepEqual(bank.questions.map((question) => question.text), ['真实题干', '标题题干'])
})

test('skips the supplied Pintia frontend templates and falls back to real descriptions', () => {
  const templates = [
    '这是一道完型题模板，选中后点击添加填空。',
    '这是一个函数题模板，这里写题目要求。\n例如：本题要求实现一个函数，可统计任一整数中某个位数出现的次数。',
    '这是程序填空题模板。\n在这里填写题目要求，例如：本题目要求打印“Hello World!”。',
    '这是一道填空题模板，选中后点击添加填空。',
    '这是一个编程题模板。\n\n请在这里写题目描述。例如：本题目要求读入2个整数A和B，然后输出它们的和。',
    '这是一个多文件编程题的样例。请在这里写题目描述。',
    '这是一个图形化编程题模板',
    '这是一个多选题的样例。答案为AC，分值为2分。'
  ]
  const bank = parseQuestionBank({
    questions: templates.map((content, index) => ({
      type: 'SUBJECTIVE',
      content,
      apiData: { description: `真实题干 ${index + 1}` }
    }))
  })

  assert.deepEqual(
    bank.questions.map((question) => question.text),
    templates.map((_template, index) => `真实题干 ${index + 1}`)
  )
})

test('removes only the SQL template prefix when it precedes a real question', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'SQL_PROGRAMMING',
      content: '这是一个SQL编程题模板。\n查询 Grade 表中的记录，并按成绩排序。\n\n### 表结构',
      title: '短标题'
    }]
  })

  assert.equal(bank.questions[0].text, '查询 Grade 表中的记录，并按成绩排序。\n\n### 表结构')
})

test('removes the programming template heading while preserving a real prompt', () => {
  const bank = parseQuestionBank({
    questions: [
      {
        type: 'PROGRAMMING',
        content: '这是一个编程题模板。\n\n某公司根据包裹重量计算运费，请输出对应金额。'
      },
      {
        type: 'FILL_IN_THE_BLANK',
        content: '这是一道填空题模板。\n请计算本题的结果。'
      }
    ]
  })

  assert.deepEqual(bank.questions.map((question) => question.text), [
    '某公司根据包裹重量计算运费，请输出对应金额。',
    '请计算本题的结果。'
  ])
})

test('removes standalone SQL placeholder lines without stripping matching prose elsewhere', () => {
  const bank = parseQuestionBank({
    questions: [
      {
        type: 'SQL_PROGRAMMING',
        content: '这是一个SQL编程题模板。\n请在这里给出输出样例。\n查询 Grade 表中的记录。'
      },
      {
        type: 'SUBJECTIVE',
        content: '请在这里给出输出样例。'
      }
    ]
  })

  assert.equal(bank.questions[0].text, '查询 Grade 表中的记录。')
  assert.equal(bank.questions[1].text, '请在这里给出输出样例。')
})

test('strips the program-fill template heading before placing its inline blank', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
      content: '这是程序填空题模板。\n输出：@@[](1)'
    }]
  })

  assert.equal(bank.questions[0].blankCount, 1)
  assert.equal(bank.questions[0].text, '输出：\uE0000\uE001')
})

test('uses the title instead of a default SQL template description', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'SQL_PROGRAMMING',
      content: '这是一个SQL编程题模板。\n\n请在这里写题目描述。例如：本题目要求编写SQL语句，检索出 Student 表中 id > 50 的记录。',
      title: '查询符合条件的学生'
    }]
  })

  assert.equal(bank.questions[0].text, '查询符合条件的学生')
})

test('keeps a short real body after the SQL template prefix', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'SQL_PROGRAMMING',
      content: '这是一个SQL编程题模板。\n短题干',
      title: '有效题目标题'
    }]
  })

  assert.equal(bank.questions[0].text, '短题干')
})

test('converts existing fill-in labels without duplicating configured blank positions', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK',
      content: '填写：<br>【填空1】&nbsp;[填空2]\\____\\_',
      apiData: {
        problemConfig: {
          fillInTheBlankProblemConfig: {
            blanks: [{ index: 8 }, { index: 16 }]
          }
        }
      }
    }]
  })

  assert.equal(bank.questions[0].blankCount, 2)
  assert.equal(bank.questions[0].text, '填写：\n\uE0000\uE001 \uE0001\uE001____')
})

test('places programming blanks inside code and counts each platform marker once', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
      content: '完成代码：\n\n```java\nint total = @@[](3);\nif (@@[](4)) total++;\n```',
      apiData: {
        problemConfig: {
          fillInTheBlankForProgrammingProblemConfig: {
            blanks: [{ index: 33 }, { index: 48 }]
          }
        }
      }
    }]
  })

  assert.equal(bank.questions[0].blankCount, 2)
  assert.equal(
    bank.questions[0].text,
    '完成代码：\n\n```java\nint total = \uE0000\uE001;\nif (\uE0001\uE001) total++;\n```'
  )
})

test('inserts programming blanks from their dedicated config when markers are absent', () => {
  const content = '```java\nint result = ;\n```'
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
      content,
      apiData: {
        problemConfig: {
          fillInTheBlankForProgrammingProblemConfig: {
            blanks: [{ index: content.indexOf(';') }]
          }
        }
      }
    }]
  })

  assert.equal(bank.questions[0].blankCount, 1)
  assert.equal(bank.questions[0].text, '```java\nint result = \uE0000\uE001;\n```')
})

test('maps programming blanks from the API description and makes remaining underline placeholders interactive', () => {
  const content = '```html\n________足球&nbsp;________篮球&nbsp;________游泳\n<textarea ="60"></textarea>\n<td ="2">________</td>\n```'
  const description = '```html\n<input type="checkbox">足球&nbsp;<input type="checkbox">篮球&nbsp;<input type="checkbox">游泳\n<textarea ="60"></textarea>\n<td ="2"><input type="button"></td>\n```'
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
      content,
      apiData: {
        description,
        problemConfig: {
          fillInTheBlankForProgrammingProblemConfig: {
            blanks: [
              { index: description.indexOf('="60"') },
              { index: description.indexOf('="2"') }
            ]
          }
        }
      }
    }]
  })

  assert.equal(bank.questions[0].blankCount, 6)
  assert.equal(bank.questions[0].text, [
    '```html',
    '\uE0000\uE001足球 \uE0001\uE001篮球 \uE0002\uE001游泳',
    '<textarea \uE0003\uE001="60"></textarea>',
    '<td \uE0004\uE001="2">\uE0005\uE001</td>',
    '```'
  ].join('\n'))
})

test('indexes programming underline placeholders from zero when no blank config exists', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
      content: '```java\nString value = ________;\n```'
    }]
  })

  assert.equal(bank.questions[0].blankCount, 1)
  assert.equal(bank.questions[0].text, '```java\nString value = \uE0000\uE001;\n```')
})

test('resolves Pintia image placeholders to their HTTPS sources', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'SUBJECTIVE',
      prompt: '查看图片：![表结构](~/diagram.png)',
      images: [{
        url: 'https://images.ptausercontent.com/diagram.png',
        markdownPath: '~/diagram.png'
      }]
    }]
  })
  assert.equal(bank.questions[0].text, '查看图片：![表结构](https://images.ptausercontent.com/diagram.png)')
  assert.deepEqual(bank.questions[0].imageUrls, [])
})

test('resolves Pintia image placeholders without image metadata', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'SUBJECTIVE',
      content: '查看图片：![结构图](~/diagram.png)'
    }]
  })

  assert.equal(bank.questions[0].text, '查看图片：![结构图](https://images.ptausercontent.com/diagram.png)')
})

test('removes inline choices when the export also provides a separate options list', () => {
  const bank = parseQuestionBank({
    questions: [{
      type: 'MULTIPLE_CHOICE',
      prompt: '每一行叫做记录或（）。 @[](2) A. 元组 B. 域',
      options: ['元组', '域']
    }]
  })
  assert.equal(bank.questions[0].text, '每一行叫做记录或（）。')
  assert.deepEqual(bank.questions[0].options, ['元组', '域'])
})

test('rejects empty or malformed question banks', () => {
  assert.throws(() => parseQuestionBank({ questions: [] }), /没有可练习/)
  assert.throws(() => parseQuestionBank({
    questions: [{ type: 'MULTIPLE_CHOICE', prompt: '题目' }, null]
  }), /第 2 道题缺少有效题型/)
})

test('matches answers by exact ID and rejects a different problem set', () => {
  const answers = parseAnswerFile({
    problemSetId: 'set-1',
    answers: [{
      questionNumber: 1,
      problemId: 'q-1',
      type: 'MULTIPLE_CHOICE',
      answer: 'A'
    }]
  }, 'set-1')
  assert.equal(answers.get('q-1')?.answer, 'A')
  const aliases = parseAnswerFile({
    problemSetId: null,
    answers: [
      { questionNumber: 1, problemId: 'q-2', type: 'SINGLE_CHOICE', answer: 'B' },
      { questionNumber: 2, problemId: 'q-3', type: 'TRUE_FALSE', answer: false }
    ]
  }, null)
  assert.equal(aliases.get('q-2')?.answer, 'B')
  assert.equal(aliases.get('q-3')?.answer, false)
  assert.throws(() => parseAnswerFile({
    problemSetId: 'other-set',
    answers: []
  }, 'set-1'), /不匹配/)
})

test('uses the question ID rather than an alternate problem ID for answer matching', () => {
  const bank = parseQuestionBank({
    questions: [{
      id: 'question-id',
      problemId: 'alternate-problem-id',
      type: 'MULTIPLE_CHOICE',
      content: '题目'
    }]
  })
  const answers = parseAnswerFile({
    problemSetId: null,
    answers: [{
      questionNumber: 1,
      problemId: 'question-id',
      type: 'MULTIPLE_CHOICE',
      answer: 'A'
    }]
  }, null)

  assert.equal(bank.questions[0].id, 'question-id')
  assert.equal(answers.has(bank.questions[0].id), true)
})

test('rejects duplicate answer IDs and unsupported answer shapes', () => {
  const item = { questionNumber: 1, problemId: 'q-1', type: 'MULTIPLE_CHOICE', answer: 'A' }
  assert.throws(() => parseAnswerFile({ problemSetId: null, answers: [item, item] }, null), /problemId 重复/)
  assert.throws(() => parseAnswerFile({
    problemSetId: null,
    answers: [{ ...item, answer: ['A'] }]
  }, null), /单选答案必须是非空字符串/)
})

test('keeps old multiple-choice answer arrays', () => {
  const answers = parseAnswerFile({
    problemSetId: null,
    answers: [{
      questionNumber: 1,
      problemId: 'q-1',
      type: 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER',
      answer: ['A', 'C']
    }]
  }, null)
  assert.deepEqual(answers.get('q-1')?.answer, ['A', 'C'])
})

test('merges question banks in order, deduplicates IDs, and keeps first matching answers', () => {
  const firstBank = parseQuestionBank({
    title: '第一份',
    questions: [
      { id: 'q-1', number: 1, type: 'MULTIPLE_CHOICE', content: '原题', options: ['甲'], score: 2 },
      { number: 2, type: 'SUBJECTIVE', content: '无 ID 的题目', score: 3 }
    ]
  })
  const secondBank = parseQuestionBank({
    title: '第二份',
    questions: [
      { id: 'q-1', number: 8, type: 'MULTIPLE_CHOICE', content: '重复题', options: ['乙'], score: 8 },
      { id: 'q-3', number: 12, type: 'MULTIPLE_CHOICE', content: '新增题', options: ['丙'], score: 4 },
      { number: 2, type: 'SUBJECTIVE', content: '另一道无 ID 的题目', score: 5 }
    ]
  })
  const firstAnswers = parseAnswerFile({
    problemSetId: null,
    answers: [{ questionNumber: 1, problemId: 'q-1', type: 'MULTIPLE_CHOICE', answer: 'A' }]
  }, null)
  const secondAnswers = parseAnswerFile({
    problemSetId: null,
    answers: [
      { questionNumber: 8, problemId: 'q-1', type: 'MULTIPLE_CHOICE', answer: 'B' },
      { questionNumber: 12, problemId: 'q-3', type: 'MULTIPLE_CHOICE', answer: 'A' }
    ]
  }, null)

  const merged = mergeQuestionBanks([
    { bank: firstBank, answers: firstAnswers },
    { bank: secondBank, answers: secondAnswers }
  ])
  assert.equal(merged.bank.title, '第一份 + 第二份')
  assert.deepEqual(merged.bank.questions.map((question) => question.text), [
    '原题', '无 ID 的题目', '新增题', '另一道无 ID 的题目'
  ])
  assert.deepEqual(merged.bank.questions.map((question) => question.number), [1, 2, 3, 4])
  assert.deepEqual(merged.bank.questions.map((question) => question.sourceNumber), [1, 2, 12, 2])
  assert.equal(merged.bank.questions[1].key === merged.bank.questions[3].key, false)
  assert.equal(merged.bank.totalScore, 14)
  assert.equal(merged.duplicateCount, 1)
  assert.equal(merged.answers.get('q-1')?.answer, 'A')
  assert.equal(merged.answers.get('q-3')?.answer, 'A')
  assert.throws(() => mergeQuestionBanks([{ bank: firstBank, answers: firstAnswers }]), /至少选择两个题库/)
})

test('names larger merged banks with the first source and total source count', () => {
  const banks = ['甲题集', '乙题集', '丙题集'].map((title, index) => parseQuestionBank({
    title,
    questions: [{ id: `q-${index}`, type: 'SUBJECTIVE', content: title }]
  }))
  const merged = mergeQuestionBanks(banks.map((bank) => ({ bank, answers: new Map() })))

  assert.equal(merged.bank.title, '甲题集 等 3 套')
})

test('shuffles a copy and creates a bounded random selection', () => {
  const source = [1, 2, 3]
  assert.deepEqual(shuffleQuestions(source, () => 0), [2, 3, 1])
  assert.deepEqual(source, [1, 2, 3])
  assert.equal(randomQuestionSet(source, 2, () => 0).length, 2)
  assert.deepEqual(randomQuestionSet([1, 2], 10, () => 0), [2, 1])
  assert.deepEqual(randomQuestionSet([1, 2], -1, () => 0), [])
})
