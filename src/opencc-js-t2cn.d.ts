// opencc-js 的精简入口（只含繁→简词典，69KB）；@types/opencc-js 只声明了带全部词典的主入口
declare module 'opencc-js/t2cn' {
  export { Converter, CustomConverter } from 'opencc-js'
}
