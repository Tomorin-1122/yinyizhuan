import { describe, it, expect } from 'vitest'
import { parseCitationText } from './parser'
import { formatLSYJ } from './formatters/lsyj'
import { Citation } from './types'

describe('parseCitationText', () => {
  // ─── 中文著作 ────────────────────────────────────────
  describe('中文著作', () => {
    it('解析基本著作（著）', () => {
      const result = parseCitationText('赵景深：《文坛忆旧》，北新书局，1948年，第43页。')
      expect(result.title).toBe('文坛忆旧')
      expect(result.authors).toBeDefined()
      expect(result.authors![0].name).toBe('赵景深')
      expect(result.publisher).toBe('北新书局')
      expect(result.publishYear).toBe('1948')
      expect(result.pages).toBe('43')
    })

    it('解析含主编的著作', () => {
      const result = parseCitationText('张岱年主编：《中国哲学史》，北京大学出版社，2003年。')
      expect(result.title).toBe('中国哲学史')
      expect(result.authors![0].name).toContain('张岱年')
      expect(result.publisher).toBe('北京大学出版社')
      expect(result.publishYear).toBeDefined()
    })

    it('解析含译者的著作', () => {
      const result = parseCitationText('费正清著，张沛译：《中国：传统与变迁》，世界知识出版社，2002年。')
      expect(result.title).toBeDefined()
      expect(result.publisher).toBe('世界知识出版社')
    })
  })

  // ─── 出版信息（《历史研究》脚注体例） ─────────────────
  describe('出版信息', () => {
    it('带出版地：出版地和出版社都进表单', () => {
      const result = parseCitationText('余英时：《朱熹的历史世界》，北京：三联书店，2004年。')
      expect(result.publishPlace).toBe('北京')
      expect(result.publisher).toBe('三联书店')
      expect(result.publishYear).toBe('2004')
    })

    it('多作者时不会把第二作者当成出版地', () => {
      const result = parseCitationText('赵冈，陈钟毅：《中国土地制度史》，台北：联经出版事业公司，1982年。')
      expect(result.authors!.map(a => a.name)).toEqual(['赵冈', '陈钟毅'])
      expect(result.publishPlace).toBe('台北')
      expect(result.publisher).toBe('联经出版事业公司')
    })

    it('题名后的译者署名不会被当成出版社', () => {
      const result = parseCitationText('王五：《某书》，张三译，上海译文出版社，2005年。')
      expect(result.publisher).toBe('上海译文出版社')
    })

    it('出版社与版次年份连写：「中华书局2010年版」', () => {
      const result = parseCitationText('张三：《书名》，中华书局2010年版，第25页。')
      expect(result.publisher).toBe('中华书局')
      expect(result.publishYear).toBe('2010')
      expect(result.pages).toBe('25')

      const withPlace = parseCitationText('张三：《书名》，北京：中华书局2010年版，第25页。')
      expect(withPlace.publishPlace).toBe('北京')
      expect(withPlace.publisher).toBe('中华书局')
    })

    it('已知出版社自动补出版地', () => {
      const result = parseCitationText('张三：《中国哲学史》，北京大学出版社，2003年。')
      expect(result.publishPlace).toBe('北京')
    })

    it('单独出现的会议地点不会被当成出版社', () => {
      expect(parseCitationText('张三：《某论文》，《某论文集》，北京，2010年。').publisher).toBeUndefined()
      expect(parseCitationText('张三：《某书》，北京，2010年。').publisher).toBeUndefined()
    })

    it('析出文献只认带出版社字样的段落', () => {
      expect(parseCitationText('张三：《某论文》，《某论文集》，中华书局，2010年。').publisher).toBe('中华书局')
      expect(parseCitationText('张三：《某论文》，《某论文集》，中国人民大学清史研究所，2010年。').publisher).toBeUndefined()
    })

    it('期刊的卷期不会被当成出版社', () => {
      const result = parseCitationText('王笛：《茶馆》，《历史研究》第40卷第3期，2018年，第12页。')
      expect(result.publisher).toBeUndefined()
    })
  })

  // ─── 类型判断 ────────────────────────────────────────
  describe('类型判断', () => {
    it('题名里的字眼不决定类型', () => {
      expect(parseCitationText('张三：《国际会议史》，北京：中华书局，2010年。').type).toBe('book')
      expect(parseCitationText('李四：《明清档案概论》，上海：上海古籍出版社，2005年。').type).toBe('book')
      expect(parseCitationText('张三：《博士学位论文写作指南》，北京：高等教育出版社，2010年。').type).toBe('book')
    })

    it('论文集名里的「会议」仍能识别会议论文', () => {
      const result = parseCitationText('张三：《某论文》，《国际会议论文集》，北京：中华书局，2010年。')
      expect(result.type).toBe('conference')
      expect(result.bookTitle).toBe('国际会议论文集')
    })

    it('学位论文：类型、性质、学校', () => {
      const result = parseCitationText('伍强胜：《万斯同哲学思想研究》，博士学位论文，东南大学历史系，2020年。')
      expect(result.type).toBe('thesis')
      expect(result.thesisType).toBe('博士学位论文')
      expect(result.institution).toBe('东南大学历史系')
    })
  })

  // ─── 中文期刊 ────────────────────────────────────────
  describe('中文期刊', () => {
    it('解析基本期刊文章', () => {
      const result = parseCitationText('王笛：《茶馆：成都的公共生活和微观世界》，《历史研究》2018年第3期，第12-20页。')
      expect(result.title).toBe('茶馆：成都的公共生活和微观世界')
      expect(result.type).toBe('journal')
      expect(result.journalName).toBeDefined()
    })
  })

  // ─── GB/T 7714 ───────────────────────────────────────
  describe('GB/T 7714', () => {
    it('中文期刊带卷号', () => {
      const result = parseCitationText('作者.题名[J].历史研究,2020,40(3):25-40.')
      expect(result.language).toBe('zh')
      expect(result.volumeNumber).toBe('40')
      expect(result.issue).toBe('3')
      expect(result.pages).toBe('25-40')
    })

    it('英文期刊按英文处理，裸数字卷号不丢', () => {
      const result = parseCitationText('SMITH J. Imagining the past[J]. American Historical Review, 2020, 125(2): 500-530.')
      expect(result.language).toBe('en')
      expect(result.volumeNumber).toBe('125')
      expect(result.issue).toBe('2')
      expect(result.pages).toBe('500-530')
      expect(formatLSYJ(result as Citation)).toBe('SMITH J, "Imagining the past", *American Historical Review*, Vol. 125, No. 2, 2020, pp.500-530.')
    })

    it('英文学位论文不带中文的「学位论文」', () => {
      const result = parseCitationText('Lee K. Title[D]. Columbia University, 2010.')
      expect(result.language).toBe('en')
      expect(result.thesisType).toBeUndefined()
      expect(result.institution).toBe('Columbia University')
    })

    it('析出文献 [A]//：文集责任者、文集题名、出版信息', () => {
      const result = parseCitationText('[1]张三. 明代财政研究[A]//李四. 明史研究论集[C]. 北京: 中华书局, 2010: 25-40.')
      expect(result.type).toBe('chapter')
      expect(result.bookAuthors!.map(a => a.name)).toEqual(['李四'])
      expect(result.bookTitle).toBe('明史研究论集')
      expect(result.publishPlace).toBe('北京')
      expect(result.publisher).toBe('中华书局')
      expect(result.publishYear).toBe('2010')
      expect(result.pages).toBe('25-40')
      expect(formatLSYJ(result as Citation)).toBe('张三：《明代财政研究》，李四：《明史研究论集》，北京：中华书局，2010年，第25-40页。')
    })

    it('析出文献省略出版地', () => {
      const result = parseCitationText('张三. 明代财政研究[M]//明史研究论集. 中华书局, 2010: 25-40.')
      expect(result.type).toBe('chapter')
      expect(result.bookTitle).toBe('明史研究论集')
      expect(result.publishPlace).toBeUndefined()
      expect(result.publisher).toBe('中华书局')
    })

    it('析出文献有多个文集责任者', () => {
      const result = parseCitationText('张三. 明代财政研究[A]//李四，王五. 明史研究论集[C]. 济南: 齐鲁书社, 1997: 73.')
      expect(result.bookAuthors!.map(a => a.name)).toEqual(['李四', '王五'])
    })

    it('旧式写法（没有 //，靠文集题名后的 [C] 识别）', () => {
      const result = parseCitationText('[1]张三. 题名[A]. 李四. 论文集名[C]. 北京: 中华书局, 2010: 25-40.')
      expect(result.type).toBe('chapter')
      expect(result.bookTitle).toBe('论文集名')
      expect(result.publishPlace).toBe('北京')
    })

    it('档案 [A]：日期、卷宗号、藏所', () => {
      const result = parseCitationText('[1]某档案[A]. 1917年9月15日. 北洋档案1011—5961. 中国第二历史档案馆藏.')
      expect(result.type).toBe('archive')
      expect(result.archiveDate).toBe('1917年9月15日')
      expect(result.archiveNumber).toBe('北洋档案1011—5961')
      expect(result.archiveLocation).toBe('中国第二历史档案馆藏')
      expect(formatLSYJ(result as Citation)).toBe('《某档案》，1917年9月15日，北洋档案1011—5961，中国第二历史档案馆藏。')
    })
  })

  // ─── 英文著作 ────────────────────────────────────────
  describe('英文著作', () => {
    it('解析单作者英文著作', () => {
      const result = parseCitationText('Fairbank, J. K. China: A New History. Harvard University Press, 1992.')
      expect(result.language).toBe('en')
      expect(result.title).toBeDefined()
      expect(result.publishYear).toBeDefined()
    })
  })

  // ─── 残缺输入 ────────────────────────────────────────
  describe('残缺输入', () => {
    it('空字符串不崩溃', () => {
      expect(() => parseCitationText('')).not.toThrow()
    })

    it('只有标题不崩溃', () => {
      const result = parseCitationText('《某本书》')
      expect(result).toBeDefined()
      expect(result.title).toBeDefined()
    })

    it('随机文本不崩溃', () => {
      expect(() => parseCitationText('hello world 12345')).not.toThrow()
    })
  })

  // ─── 混合语言 ────────────────────────────────────────
  describe('混合语言', () => {
    it('中文标题+英文作者', () => {
      const result = parseCitationText('John Smith：《中国历史研究》，人民出版社，2020年。')
      expect(result).toBeDefined()
      expect(result.title).toBeDefined()
      expect(result.publisher).toBe('人民出版社')
    })
  })
})
