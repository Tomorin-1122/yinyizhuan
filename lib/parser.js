"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseCitationText = parseCitationText;
exports.parseEnglishCitation = parseEnglishCitation;
exports.parseEnglishAPA = parseEnglishAPA;
const utils_1 = require("./utils");
const publisher_places_1 = require("./publisher-places");
function fillPublishPlace(c) {
    if (c.type === 'book' && !c.publishPlace && c.publisher) {
        const place = (0, publisher_places_1.lookupPlace)(c.publisher);
        if (place)
            return { ...c, publishPlace: place };
    }
    return c;
}
function parseCitationText(text) {
    const normalizedText = text.trim();
    const id = (0, utils_1.generateId)();
    // 豆瓣图书多行格式（优先检测，避免被 GB/T 误判）
    const douban = parseDoubanBook(normalizedText);
    if (douban) {
        return fillPublishPlace({ id, rawText: normalizedText, language: 'zh', ...douban });
    }
    // GB/T 7714 格式
    const normalizedSingle = normalizedText.replace(/\s+/g, ' ');
    const gbt = parseGBT7714Style(normalizedSingle);
    if (gbt) {
        return fillPublishPlace({ id, language: (0, utils_1.detectLanguage)(normalizedSingle), rawText: normalizedSingle, ...gbt });
    }
    const language = (0, utils_1.detectLanguage)(normalizedText);
    const singleLine = normalizedText.replace(/\s+/g, ' ');
    const type = detectType(singleLine, language);
    let result = { id, language, type, rawText: singleLine };
    // 古籍：自动推断子类型
    if (type === 'ancient') {
        result.ancientSubType = inferAncientSubType(singleLine);
    }
    if (language === 'zh') {
        result = { ...result, ...parseChineseCitation(singleLine, type) };
    }
    else {
        result = { ...result, ...parseEnglishCitation(singleLine) };
    }
    return fillPublishPlace(result);
}
// ─── 豆瓣图书多行格式 ──────────────────────────────────────────────
// 触发条件：含 "出版社:" 或 "出版年:" 或 "ISBN:" 关键词
function parseDoubanBook(text) {
    const hasPublisher = /出版社[:：]/.test(text);
    const hasYear = /出版年[:：]/.test(text);
    const hasISBN = /ISBN[:：]/.test(text);
    if (!hasPublisher && !(hasYear && hasISBN))
        return null;
    // 如果输入没有换行（如 API 传输时 \n 丢失），在豆瓣关键词前插入换行
    let normalized = text;
    if (!/\n/.test(text)) {
        const keywords = ['作者', '出版社', '出版年', 'ISBN', '译者', '副标题', '丛书', '定价', '装帧'];
        for (const kw of keywords) {
            normalized = normalized.replace(new RegExp(`[ 　]+${kw}[:：]`, 'g'), `\n${kw}：`);
        }
        normalized = normalized.trim();
    }
    const lines = normalized.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const result = { type: 'book' };
    // 提取结构化字段（key: value 行）
    const fields = {};
    const structuredIdx = new Set();
    lines.forEach((line, i) => {
        const m = /^(.{1,8})[:：](.+)$/.exec(line);
        if (m) {
            fields[m[1].trim()] = m[2].trim();
            structuredIdx.add(i);
        }
    });
    // 未被识别为结构化字段的前几行视为标题行
    const titleLines = lines.filter((_, i) => !structuredIdx.has(i)).slice(0, 2);
    // 提取作者（结构化字段优先）
    const authorField = fields['作者'] || fields['作  者'] || '';
    if (authorField) {
        // 去除括号内的国籍/朝代注释，如 (美) 或 [美]
        const cleanAuthor = authorField.replace(/^[\[(（【][^)\]）】]+[\]）】)]\s*/, '').trim();
        result.authors = cleanAuthor.split(/[,，、；;]/).map(n => ({ name: n.trim() })).filter(a => a.name);
    }
    // 从"作者"字段行（豆瓣有时写成 "卫所、军户与军役作者: 于志嘉"）提取
    if (!result.authors || result.authors.length === 0) {
        for (const [k, v] of Object.entries(fields)) {
            if (k.includes('作者')) {
                result.authors = [{ name: v.trim() }];
                break;
            }
        }
    }
    // 豆瓣特殊格式：某行同时含书名和"作者"（如 "书名作者: 于志嘉"）
    // 需要在标题解析前处理，提取作者并标记该行
    if (!result.authors || result.authors.length === 0) {
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (/作者[:：]/.test(line) && !structuredIdx.has(i)) {
                const m = /作者[:：](.+)$/.exec(line);
                if (m) {
                    result.authors = [{ name: m[1].trim() }];
                    break;
                }
            }
        }
    }
    // 译者
    const translatorField = fields['译者'] || '';
    if (translatorField) {
        result.translators = translatorField.split(/[,，、；;]/).map(n => ({ name: n.trim() })).filter(a => a.name);
    }
    // 标题：titleLines[0] 为主标题，[1] 为副标题，用——连接
    // 过滤掉含"作者:"的行（已处理为作者字段）
    const filteredTitleLines = titleLines.filter(line => {
        // 如果这行是"书名作者: xxx"格式，只取书名部分
        if (/作者[:：]/.test(line))
            return false;
        return true;
    });
    if (filteredTitleLines.length > 0) {
        let mainTitle = filteredTitleLines[0];
        // 若主标题行也含"作者:"，取冒号前的部分作为标题
        const authorInTitle = /作者[:：]/.exec(mainTitle);
        if (authorInTitle) {
            mainTitle = mainTitle.slice(0, authorInTitle.index).trim();
        }
        if (filteredTitleLines.length > 1 && filteredTitleLines[1] && !fields[filteredTitleLines[1]]) {
            result.title = `${mainTitle}——${filteredTitleLines[1]}`;
        }
        else {
            result.title = mainTitle;
        }
    }
    else if (titleLines.length > 0) {
        // 降级：从含"作者:"的行中提取书名
        const lineWithAuthor = titleLines.find(l => /作者[:：]/.test(l));
        if (lineWithAuthor) {
            const m = /^(.+?)作者[:：]/.exec(lineWithAuthor);
            if (m)
                result.title = m[1].trim();
        }
    }
    // 出版社
    result.publisher = fields['出版社'] || fields['出 版 社'] || '';
    // 出版年（取前4位数字）
    const yearRaw = fields['出版年'] || fields['出版年份'] || '';
    const yearM = /(\d{4})/.exec(yearRaw);
    if (yearM)
        result.publishYear = yearM[1];
    // 页数存入 notes 做提示
    if (fields['页数'])
        result.notes = `共${fields['页数']}页`;
    return result;
}
// ─── GB/T 7714 格式解析 ─────────────────────────────────────────────
function parseGBT7714Style(text) {
    const withSeq = /^[\[【]?\d+[\]】]?\s*(.+)$/.exec(text);
    const body = withSeq ? withSeq[1].trim() : text;
    const typeTagMatch = /\[(J|M|D|N|C|EB\/OL|G|R|A|Z|S|P)\]/i.exec(body);
    if (!typeTagMatch)
        return null;
    const typeTag = typeTagMatch[1].toUpperCase();
    const tagIndex = body.indexOf(typeTagMatch[0]);
    const beforeTag = body.slice(0, tagIndex);
    const afterTag = body.slice(tagIndex + typeTagMatch[0].length).replace(/^[.\s]+/, '');
    const dotIdx = beforeTag.lastIndexOf('.');
    let authorsStr = '';
    let title = '';
    if (dotIdx > 0) {
        authorsStr = beforeTag.slice(0, dotIdx).trim();
        title = beforeTag.slice(dotIdx + 1).trim();
    }
    else {
        title = beforeTag.trim();
    }
    authorsStr = authorsStr.replace(/^[\[【]?\d+[\]】]\s*/, '').trim();
    const authors = authorsStr
        ? authorsStr.split(/[,，、;；]+/).map(a => ({ name: a.trim() })).filter(a => a.name)
        : [];
    const type = gbtTagToType(typeTag);
    const result = { type, title, authors };
    // 析出文献：[X]//专著责任者.专著题名.出版地:出版者,年:页码
    // 旧式写法没有 //，靠宿主题名自带的 [C]/[M] 标识识别
    const isAnalytic = typeTag !== 'C' && (/^\/\//.test(afterTag) ||
        (['A', 'M', 'G', 'J'].includes(typeTag) && /\[[A-Z/]+\]/.test(afterTag)));
    if (isAnalytic) {
        result.type = 'chapter';
        Object.assign(result, parseAnalyticHost(afterTag.replace(/^\/\//, '')));
    }
    else if (type === 'thesis') {
        // 学位论文：提取 thesisType
        const thesisTypeMatch = /博士|硕士|本科/.exec(afterTag + ' ' + title);
        if (thesisTypeMatch) {
            result.thesisType = thesisTypeMatch[0] + '学位论文';
        }
        else if ((0, utils_1.detectLanguage)(afterTag + ' ' + title) === 'zh') {
            // 英文学位论文的引文里不该出现中文的「学位论文」
            result.thesisType = '学位论文';
        }
        // 地点:学校,年份
        const instMatch = /^([^,，:\：]+)[:\：]([^,，]+)/.exec(afterTag);
        if (instMatch) {
            result.publishPlace = instMatch[1].trim();
            result.institution = instMatch[2].trim();
        }
        else {
            // 无地点时直接取学校
            const schoolMatch = /^([^,，]+)/.exec(afterTag);
            if (schoolMatch)
                result.institution = schoolMatch[1].trim();
        }
        const yearMatch = /(\d{4})/.exec(afterTag);
        if (yearMatch)
            result.publishYear = yearMatch[1];
    }
    else if (type === 'conference') {
        // 会议论文：作者.题名[C]//组织者.论文集名.出版地:出版社,年份:页码
        // 或：作者.题名[C]//组织者.论文集名.出版社,年份:页码（无出版地）
        // 或：作者.题名[C]//论文集名.出版社,年份:页码（无组织者）
        const doubleSep = afterTag.replace(/^\/\//, '').trim();
        // 用句号分段（注意末尾可能没有句号）
        const parts = doubleSep.split(/[.。]/).map(s => s.trim()).filter(Boolean);
        // parts[0] = 组织者（可能含逗号分隔的多个机构）或论文集名
        // parts[1] = 论文集名 或 "出版地:出版社,年份:页码"
        // parts[2] = "出版地:出版社,年份:页码" 或 "出版社,年份:页码"
        // 判断 parts[0] 是否为组织者：如果 parts.length >= 3，则 parts[0]=组织者, parts[1]=论文集名, parts[2]=出版信息
        // 如果 parts.length == 2，则 parts[0]=论文集名, parts[1]=出版信息（无组织者）
        // 如果 parts.length == 1，则 parts[0]=论文集名（无出版信息）
        let orgPart = '';
        let titlePart = '';
        let pubPart = '';
        if (parts.length >= 3) {
            orgPart = parts[0];
            titlePart = parts[1];
            pubPart = parts.slice(2).join('. ');
        }
        else if (parts.length === 2) {
            titlePart = parts[0];
            pubPart = parts[1];
        }
        else {
            titlePart = parts[0] || '';
        }
        result.bookTitle = titlePart;
        // 提取会议组织者（顿号分隔的多个机构）→ 存入 bookAuthors
        if (orgPart) {
            result.bookAuthors = orgPart.split(/[,，]/).map(s => s.trim()).filter(Boolean).map(name => ({ name }));
        }
        // 从 pubPart 提取出版地、出版社、年份、页码
        // 格式1：天津：天津古籍出版社,2005:12-23
        // 格式2：天津古籍出版社,2005:12-23（无出版地）
        // 格式3：[出版者不详],2012:101-114（无出版地无出版社）
        const pubPlaceMatch = /^([^:，,]+)[:：]([^,，]+)/.exec(pubPart);
        if (pubPlaceMatch) {
            result.publishPlace = pubPlaceMatch[1].trim();
            result.publisher = pubPlaceMatch[2].trim();
        }
        else {
            // 无出版地，只有出版社
            const pubOnlyMatch = /^([^,，]+)/.exec(pubPart);
            if (pubOnlyMatch) {
                const pubName = pubOnlyMatch[1].trim();
                // 检测 [出版者不详] 等标记
                if (/出版者不详|出版地不详|\[.*不详.*\]/.test(pubName)) {
                    result.publisher = '';
                    result.notes = '出版者不详，请手动填写';
                }
                else {
                    result.publisher = pubName;
                }
            }
        }
        const yearMatch = /(\d{4})/.exec(pubPart);
        if (yearMatch)
            result.publishYear = yearMatch[1];
        const pageMatch = /[:：]\s*(\d[\d\-—~]*)/.exec(pubPart);
        if (pageMatch)
            result.pages = pageMatch[1];
    }
    else if (type === 'journal') {
        // 卷号两种写法：「第3卷」「3卷」，或紧贴括号的裸数字「125(2)」
        const journalMatch = /^([^,，]+)[,，]\s*(\d{4})[,，]?\s*(?:第?(\d+)卷|(\d+)\s*(?=[(\（]))?[,，]?\s*[(\（]?(?:第?(\d+)[期号]?)[)\）]?\s*[:\：]\s*(\d[\d\-—~]*)/.exec(afterTag);
        if (journalMatch) {
            result.journalName = journalMatch[1].replace(/^[.\s]+/, '').trim();
            result.publishYear = journalMatch[2];
            const volume = journalMatch[3] || journalMatch[4];
            if (volume)
                result.volumeNumber = volume;
            if (journalMatch[5])
                result.issue = journalMatch[5];
            if (journalMatch[6])
                result.pages = journalMatch[6];
        }
        else {
            const nameMatch = /^([^,，]+)/.exec(afterTag);
            if (nameMatch)
                result.journalName = nameMatch[1].trim();
            const yearMatch = /(\d{4})/.exec(afterTag);
            if (yearMatch)
                result.publishYear = yearMatch[1];
            const issueMatch = /[(\（](\d+)[)\）]/.exec(afterTag);
            if (issueMatch)
                result.issue = issueMatch[1];
            const pageMatch = /[:\：]\s*(\d[\d\-—~]*)/.exec(afterTag);
            if (pageMatch)
                result.pages = pageMatch[1];
        }
    }
    else if (type === 'newspaper') {
        const nameMatch = /^([^,，]+)/.exec(afterTag);
        if (nameMatch)
            result.newspaperName = nameMatch[1].trim();
        const dateMatch = /(\d{4}[-\/年]\d{1,2}[-\/月]\d{1,2}日?)/.exec(afterTag);
        if (dateMatch)
            result.publishDate = dateMatch[1];
        const sectionMatch = /[(\（](\w+)[)\）]/.exec(afterTag);
        if (sectionMatch)
            result.pageSection = sectionMatch[1];
    }
    else if (type === 'electronic') {
        const urlMatch = /(https?:\/\/[^\s,，。]+)/.exec(afterTag);
        if (urlMatch)
            result.url = urlMatch[1];
        const dateMatch = /\[(\d{4}[-\/]\d{1,2}[-\/]\d{1,2})\]/.exec(afterTag);
        if (dateMatch)
            result.accessDate = dateMatch[1];
        const yearMatch = /(\d{4})/.exec(afterTag);
        if (yearMatch)
            result.publishYear = yearMatch[1];
    }
    else if (type === 'archive') {
        // 档案：题名[A].档案日期.卷宗号.藏所.
        const [archiveDate, archiveNumber, archiveLocation] = afterTag.split(/[.。]/).map(s => s.trim()).filter(Boolean);
        if (archiveDate)
            result.archiveDate = archiveDate;
        if (archiveNumber)
            result.archiveNumber = archiveNumber;
        if (archiveLocation)
            result.archiveLocation = archiveLocation;
    }
    else {
        const bookMatch = /^([^:\：,，]+)[:\：]([^,，]+)[,，]\s*(\d{4})\s*[:\：]?\s*(\d[\d\-—~]*)?/.exec(afterTag);
        if (bookMatch) {
            result.publishPlace = bookMatch[1].trim();
            result.publisher = bookMatch[2].trim();
            result.publishYear = bookMatch[3];
            if (bookMatch[4])
                result.pages = bookMatch[4];
        }
        else {
            const yearMatch = /(\d{4})/.exec(afterTag);
            if (yearMatch)
                result.publishYear = yearMatch[1];
            const pubMatch = /^([^:\：]+)[:\：]([^,，]+)/.exec(afterTag);
            if (pubMatch) {
                result.publishPlace = pubMatch[1].trim();
                result.publisher = pubMatch[2].trim();
            }
        }
    }
    return result;
}
function gbtTagToType(tag) {
    switch (tag.toUpperCase()) {
        case 'J': return 'journal';
        case 'M': return 'book';
        case 'D': return 'thesis';
        case 'N': return 'newspaper';
        case 'C': return 'conference';
        case 'EB/OL': return 'electronic';
        case 'A': return 'archive';
        default: return 'book';
    }
}
// ─── 析出文献的宿主信息 ────────────────────────────────────────────
// 专著责任者. 专著题名. 出版地: 出版者, 年: 页码（出版地可省略）
function parseAnalyticHost(rest) {
    const withPlace = /^(.*?)[.。]\s*([^.,，:：]+?)[:：]\s*([^,，:：]+)[,，]\s*(\d{4})(?:\s*[:：]\s*(\d[\d\-—~]*))?[.。]?\s*$/.exec(rest);
    const withoutPlace = /^(.*?)[.。]\s*([^.,，:：]+)[,，]\s*(\d{4})(?:\s*[:：]\s*(\d[\d\-—~]*))?[.。]?\s*$/.exec(rest);
    const match = withPlace || withoutPlace;
    let hostPart = rest;
    const result = {};
    if (match) {
        hostPart = match[1];
        if (withPlace) {
            result.publishPlace = match[2].trim();
            result.publisher = match[3].trim();
            result.publishYear = match[4];
            result.pages = match[5];
        }
        else {
            result.publisher = match[2].trim();
            result.publishYear = match[3];
            result.pages = match[4];
        }
    }
    const segments = hostPart.replace(/\[[A-Z/]+\]/g, '').split(/[.。]/).map(s => s.trim()).filter(Boolean);
    if (segments.length >= 2) {
        result.bookAuthors = segments[0].split(/[,，]/).map(name => name.trim()).filter(Boolean).map(name => ({ name }));
        result.bookTitle = segments.slice(1).join('. ');
    }
    else {
        result.bookTitle = segments[0] || '';
    }
    return result;
}
// ─── 语言/类型检测 ────────────────────────────────────────────────
function detectType(text, lang) {
    if (text.includes('转引自'))
        return 'transferred';
    if (/https?:\/\//.test(text))
        return 'electronic';
    if (lang === 'zh') {
        // 典津古籍标记 → 直接识别为古籍刻本
        if (text.includes('\u3010\u5178\u6D25\u53E4\u7C4D\u3011'))
            return 'ancient';
        // 古籍版本关键词（优先于其他检测）
        if (/刻本|抄本|寫本|写本|影印本|活字本|重寫本|稿本/.test(text))
            return 'ancient';
        if (/《[^》]+》.*?\d{4}年.*?第\d+期/.test(text))
            return 'journal';
        if (/报.*?\d{4}年\d{1,2}月\d{1,2}日.*?第\d+版/.test(text))
            return 'newspaper';
        // 学位论文/会议论文/档案只看题名以外的文字，避免《国际会议史》《明清档案概论》被题名里的字眼带偏。
        // 只抹掉第一个书名号：后面的书名号是论文集名等容器题名，是识别会议论文的主要线索
        const keywordText = text.replace(/《[^》]*》/, '');
        if (/学位论文|硕士论文|博士论文/.test(keywordText))
            return 'thesis';
        if (/会议|论文集/.test(keywordText))
            return 'conference';
        if (/档案|卷宗|编号/.test(keywordText))
            return 'archive';
    }
    else {
        // APA/英文期刊特征
        if (/\(\d{4}\)\.\s/.test(text) || /jstor\.org/.test(text))
            return 'journal';
        if (/Vol\.|No\.|pp\./i.test(text))
            return 'journal';
        if (/dissertation|thesis/i.test(text))
            return 'thesis';
        if (/archive/i.test(text))
            return 'archive';
    }
    return 'book';
}
function inferAncientSubType(text) {
    if (/刻本|活字本/.test(text))
        return 'blockprint';
    if (/抄本|寫本|写本|稿本/.test(text))
        return 'blockprint';
    if (/影印本/.test(text))
        return 'reprint';
    if (/点校|标点本|整理本/.test(text))
        return 'punctuated';
    return 'blockprint';
}
// ─── 中文解析 ────────────────────────────────────────────────────
// 出版地对这些类型有意义；期刊、学位论文、电子文献等冒号前后是别的内容（如「访问时间：」）
const PUBLISHABLE_TYPES = new Set(['book', 'chapter', 'conference', 'diary']);
// 紧挨年份的逗号段若以「第」开头或以这些字结尾，是页码、卷期、版次或署名，不是出版社
const NON_PUBLISHER_SEGMENT = /^第|^\d+([-—–~～]\d+)?$|[页册卷版本译注撰著辑编校理期号]$/;
// 出版社的字面特征：带「出版社/书局…」字样，或以这些字收尾（人民出版社、商务印书馆、…研究所、…大学）
// 题名后还有别的书名号（析出文献/会议论文）时年份前那一段可能是会议地点，只认前一种
const PUBLISHER_HINT = /出版社|出版|书局|书店|书社|书馆|公司/;
const PUBLISHER_ENDING = /[社局店馆司部会心所院厂学]$/;
function parseChineseCitation(text, type) {
    const result = {};
    const authorMatch = text.match(/^(.*?)[：《]/);
    if (authorMatch) {
        const authorStr = authorMatch[1].trim();
        result.authors = authorStr.split(/[、,，]/).filter(Boolean).map(name => ({ name: name.trim() }));
    }
    const titleMatch = text.match(/《([^》]+)》/);
    if (titleMatch) {
        result.title = titleMatch[1].trim();
        const secondTitleMatch = text.slice(text.indexOf('》') + 1).match(/《([^》]+)》/);
        if (secondTitleMatch) {
            if (type === 'journal')
                result.journalName = secondTitleMatch[1];
            else
                result.bookTitle = secondTitleMatch[1];
        }
    }
    // 学位论文特殊解析
    if (type === 'thesis') {
        const thesisTypeMatch = /博士|硕士|本科/.exec(text);
        if (thesisTypeMatch) {
            result.thesisType = thesisTypeMatch[0] + '学位论文';
        }
        else {
            result.thesisType = '学位论文';
        }
        // 学校：逗号分隔段中包含"大学"、"学院"、"研究所"
        const instMatch = /[,，]([^,，]+(?:大学|学院|研究所|研究院)[^,，]*)/.exec(text);
        if (instMatch)
            result.institution = instMatch[1].trim();
    }
    // 会议论文：分离论文集名和会议地点
    if (type === 'conference') {
        // 格式：作者：题名，《论文集名》，会议地点，年份。
        // journalName 存论文集名已由上面 secondTitleMatch 处理
        // 地点在《》后、年份前
        const afterTitle = text.slice((text.lastIndexOf('》') + 1) || 0);
        const placeMatch = /[,，]([^,，]+?(?:省|市|县|所|馆|校))[,，]/.exec(afterTitle);
        if (placeMatch)
            result.publishPlace = placeMatch[1].trim();
    }
    const yearMatch = text.match(/(\d{4})年/);
    if (yearMatch)
        result.publishYear = yearMatch[1];
    const pageMatch = text.match(/第\s*(\d+[-—～~]?\d*)\s*页/);
    if (pageMatch)
        result.pages = pageMatch[1];
    const issueMatch = text.match(/第(\d+)期/);
    if (issueMatch)
        result.issue = issueMatch[1];
    // 出版信息只在题名（最后一个书名号）之后找，否则「作者：《题名》」会被当成「出版地：出版社」
    const titleEnd = text.lastIndexOf('》') + 1 || text.indexOf('：') + 1;
    const afterTitle = text.slice(titleEnd).replace(/[。.\s]+$/, '');
    if (PUBLISHABLE_TYPES.has(type)) {
        const pubMatch = /([^\s：，。、]+)：([^\s：，。、]+)/.exec(afterTitle);
        if (pubMatch) {
            result.publishPlace = result.publishPlace || pubMatch[1];
            // 「北京：中华书局2010年版」——版次和年份并写在出版社后面
            result.publisher = pubMatch[2].replace(/\d{4}年版?$/, '');
        }
        else {
            // 没写出版地时，出版社紧挨在年份前面：「…，北新书局，1948年，第43页。」
            // 题名后还有别的书名号（析出文献/会议论文）时，年份前那一段可能是会议地点，只认带出版社字样的
            const segments = afterTitle.split(/[,，]/).map(s => s.trim()).filter(Boolean);
            const yearIdx = segments.findIndex(s => /^\d{4}年?$/.test(s));
            const candidate = yearIdx > 0 ? segments[yearIdx - 1] : '';
            const singleTitle = (text.match(/《[^》]*》/g) || []).length <= 1;
            const inline = segments.map(s => /^(.+?)\s*(\d{4})年版$/.exec(s)).find(Boolean);
            if (candidate && !/《|》/.test(candidate) && !NON_PUBLISHER_SEGMENT.test(candidate)
                && (PUBLISHER_HINT.test(candidate) || (singleTitle && PUBLISHER_ENDING.test(candidate)))) {
                result.publisher = candidate;
            }
            else if (inline) {
                result.publisher = inline[1].trim();
                result.publishYear = result.publishYear || inline[2];
            }
        }
    }
    return result;
}
// ─── 英文文献统一入口 ────────────────────────────────────────────
function parseEnglishCitation(text) {
    // 先尝试 MLA：特征是标题用双引号 "" 包裹
    if (/[""\u201C\u201D]/.test(text)) {
        const mla = parseMLA(text);
        if (mla.title)
            return mla;
    }
    // 再尝试 APA
    return parseEnglishAPA(text);
}
function parseMLA(text) {
    const result = {};
    // 作者：第一个双引号前的内容
    const quoteIdx = text.search(/[""\u201C\u201D]/);
    if (quoteIdx < 0)
        return result;
    const authorsPart = text.slice(0, quoteIdx).trim().replace(/[,.]\s*$/, '');
    result.authors = parseMLAAuthors(authorsPart);
    // 标题：双引号内的内容
    const titleMatch = /[""\u201C]([^""\u201D]+)[""\u201D]/.exec(text);
    if (titleMatch)
        result.title = titleMatch[1].trim();
    // 双引号后的内容
    const afterTitle = text.slice(titleMatch.index + titleMatch[0].length).trim().replace(/^[.,]\s*/, '');
    // 期刊名：第一个逗号前（或句号前）
    const journalMatch = /^([^,，.]+)[,，.]\s*/.exec(afterTitle);
    let rest = afterTitle;
    if (journalMatch) {
        result.journalName = journalMatch[1].trim();
        rest = afterTitle.slice(journalMatch[0].length);
    }
    // vol. X
    const volMatch = /vol\.?\s*(\d+)/i.exec(rest);
    if (volMatch)
        result.volumeNumber = volMatch[1];
    // no. Y
    const noMatch = /no\.?\s*(\d+)/i.exec(rest);
    if (noMatch)
        result.issue = noMatch[1];
    // 年份
    const yearMatch = /(\d{4})/.exec(rest);
    if (yearMatch)
        result.publishYear = yearMatch[1];
    // 页码 pp. Z 或 p. Z
    const pageMatch = /pp?\.\s*([\d–—-]+)/i.exec(rest);
    if (pageMatch)
        result.pages = pageMatch[1];
    // URL
    const urlMatch = /(https?:\/\/[^\s]+)/.exec(rest);
    if (urlMatch)
        result.url = urlMatch[1];
    // 访问日期 Accessed DATE
    const accessMatch = /accessed\s+([\w\s,]+)/i.exec(rest);
    if (accessMatch)
        result.accessDate = accessMatch[1].trim();
    result.type = 'journal';
    return result;
}
function parseMLAAuthors(authorsPart) {
    if (!authorsPart.trim())
        return [];
    // MLA: "wilensky, norman m." → 规范化为 "Wilensky, Norman M."
    // 多作者用 "; " 或 ", and " 分隔
    const segments = authorsPart.split(/;\s*|,\s*and\s+/i).map(s => s.trim()).filter(Boolean);
    return segments.map(raw => {
        // 首字母大写
        const parts = raw.split(/,\s*/).map(p => p.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' '));
        // parts[0]=姓, parts[1]=名（如果有）
        return { name: parts.length >= 2 ? `${parts[0]}, ${parts[1]}` : parts[0] };
    });
}
// ─── 英文/APA 解析 ────────────────────────────────────────────────
// 支持 APA 格式：Author, A. A., Author, B. B., & Author, C. C. (Year). Title. Journal, Vol(Issue), pages.
function parseEnglishAPA(text) {
    const result = {};
    // 提取 DOI（支持 https://doi.org/xxx、https:/doi.org/xxx 或 doi:xxx）
    const doiMatch = /https?:\/?\/?doi\.org\/([^\s]+)|doi:\s*([^\s]+)/i.exec(text);
    if (doiMatch) {
        const doi = doiMatch[1] || doiMatch[2];
        if (doi) {
            result.url = `https://doi.org/${doi}`;
        }
    }
    // 尝试 APA 格式：(Year). 或 (Year, Month). 区分作者和年份
    const apaYearMatch = /\((\d{4})[^)]*\)\./.exec(text);
    if (apaYearMatch) {
        result.publishYear = apaYearMatch[1];
        const yearPos = apaYearMatch.index;
        // 作者：年份括号之前
        const authorsPart = text.slice(0, yearPos).trim().replace(/,\s*$/, '');
        result.authors = parseAPAAuthors(authorsPart);
        // 年份之后的内容
        const afterYear = text.slice(yearPos + apaYearMatch[0].length).trim();
        // 移除末尾的 DOI/URL 以便更好解析
        const withoutDOI = afterYear.replace(/\s*(?:https?:\/\/|https?:\/)[^\s]+|\s*doi\.org\/[^\s]+|doi:[^\s]+/gi, '').trim();
        // 标题：第一个句子（到第一个 . 为止，但需要正确处理期刊名中的缩写）
        // APA 标题通常只有一个句号，后面是期刊信息
        // 匹配模式：Title. Journal, Vol(Issue), pages.
        const titleMatch = /^([^.]+(?:\.[A-Z][a-z]*)?)\.\s+(.+)$/.exec(withoutDOI);
        if (titleMatch) {
            result.title = titleMatch[1].trim();
            const rest = titleMatch[2].trim();
            // 解析期刊信息：Journal, Volume(Issue), pages.
            // 或 Journal, Volume(Issue), startPage-endPage.
            // 支持全角逗号
            const journalMatch = /^([^,，]+)[,，]\s*(\d+)(?:\((\d+)\))?,?\s*([-\d–—~]+)?/.exec(rest);
            if (journalMatch) {
                result.journalName = journalMatch[1].trim();
                result.volumeNumber = journalMatch[2];
                if (journalMatch[3])
                    result.issue = journalMatch[3];
                if (journalMatch[4])
                    result.pages = journalMatch[4];
                result.type = 'journal';
            }
            else {
                // 降级：仅提取期刊名
                const simpleJournalMatch = /^([^,，.]+)/.exec(rest);
                if (simpleJournalMatch) {
                    result.journalName = simpleJournalMatch[1].trim();
                    result.type = 'journal';
                }
            }
        }
        else {
            // 没有匹配到标题，整个 afterYear 可能是标题
            result.title = withoutDOI.trim();
        }
    }
    else {
        // 非标准 APA，降级处理
        const authorMatch = text.match(/^(.*?)[,.]/);
        if (authorMatch) {
            const authorStr = authorMatch[1].trim();
            result.authors = authorStr.split(/,\s*(?:and|&)\s*|,\s+(?=[A-Z])/).filter(Boolean).map(name => ({ name: name.trim() }));
        }
        const segments = text.split(/[,.]/);
        if (segments.length > 1) {
            result.title = segments[1].trim();
        }
        const yearMatch = text.match(/\((\d{4})\)|\b(\d{4})\b/);
        if (yearMatch)
            result.publishYear = yearMatch[1] || yearMatch[2];
        const pageMatch = text.match(/p+\.\s*(\d+[-—～~]?\d*)/i);
        if (pageMatch)
            result.pages = pageMatch[1];
        const volMatch = /Vol\.\s*(\d+)/i.exec(text);
        if (volMatch)
            result.volumeNumber = volMatch[1];
        const noMatch = /No\.\s*(\d+)/i.exec(text);
        if (noMatch)
            result.issue = noMatch[1];
    }
    return result;
}
// 解析 APA 多作者格式：Wang, R., Eisenack, K., & Tan, R.
function parseAPAAuthors(authorsPart) {
    if (!authorsPart.trim())
        return [];
    // 分割 & 和 ,
    const normalized = authorsPart.replace(/\s*&\s*/g, ', ');
    // APA 格式 "Last, F. M." 以逗号+空格+单字母区分姓与名
    // 将 "Last, F. M., Next, G." 正确切分
    const authors = [];
    // 匹配 "Last, Initials" 模式
    const pattern = /([A-Z][a-z\-']+(?:\s[A-Z][a-z\-']+)*),\s([A-Z]\.(?:\s?[A-Z]\.)*)/g;
    let m;
    while ((m = pattern.exec(normalized)) !== null) {
        authors.push(`${m[1]}, ${m[2].trim()}`);
    }
    if (authors.length > 0)
        return authors.map(n => ({ name: n }));
    // 降级：简单按 & 和连续大写字母开头段切分
    return normalized.split(/,\s+(?=[A-Z])/).map(s => ({ name: s.trim() })).filter(a => a.name);
}
