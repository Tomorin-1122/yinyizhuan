import { describe, it, expect } from 'vitest'
import { postProcessAncient } from './ancient-postprocess'
import { parseCitationText } from './parser'
import { formatLSYJ } from './formatters/lsyj'
import { Citation } from './types'

// 与 ConvertPage 的粘贴流程一致：解析结果落成刻本，再做后处理
function pasted(text: string): Citation {
  const parsed = parseCitationText(text)
  const c = { type: 'ancient', language: 'zh', authors: [], title: '', ...parsed, ancientSubType: 'blockprint' } as Citation
  postProcessAncient(c, parsed.rawText || text)
  return c
}

describe('postProcessAncient', () => {
  it('朝代写进 citation.dynasty，而不是挂在作者对象上', () => {
    const c = pasted('(明)解缙等辑：《永乐大典》卷1234，明刻本')
    expect(c.dynasty).toBe('明')
    expect(c.authors[0]).toEqual({ name: '解缙', role: '撰' })
    expect(formatLSYJ(c)).toBe('[明]解缙撰：《永乐大典》，明刻本。')
  })

  it('剥职责词时不吃掉人名末尾的字', () => {
    const c = pasted('(宋)欧阳修撰：《新唐书》卷一，宋刻本')
    expect(c.authors[0].name).toBe('欧阳修')
  })

  it('括号内的逗号不拆段：版本与馆藏分别提取', () => {
    const c = pasted('(明)解缙等辑：《永乐大典》卷1234，明崇祯壬午(十五年, 1642)刊本，国家图书馆藏')
    expect(c.ancientEdition).toBe('明崇祯壬午(十五年, 1642)刊本')
    expect(c.archiveLocation).toBe('国家图书馆藏')
  })
})
