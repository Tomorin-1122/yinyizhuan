import { isUnlocked, getRemainingCount, getTrialRemaining, getFetchMetadataRemaining } from '../lib/access'

// localStorage 就是事实源：每次渲染直接读取，父组件在转换/抓取/解锁后重渲即可刷新
export default function AccessQuotaDisplay() {
  const unlocked = isUnlocked()
  const remaining = getRemainingCount()
  const fetchRemaining = getFetchMetadataRemaining()
  const trialRemaining = getTrialRemaining()

  if (!unlocked) {
    return (
      <>
        <div>
          <span className="text-ink-400 dark:text-gray-500">今日免费剩余</span>
          <span className={`ml-2 font-mono font-bold text-lg ${trialRemaining <= 3 ? 'text-vermilion-600' : 'text-ink-950 dark:text-gray-100'}`}>
            {trialRemaining}
          </span>
          <span className="text-ink-400 dark:text-gray-500"> / 20</span>
        </div>
        <div>
          <span className="text-ink-400 dark:text-gray-500">自动抓取剩余</span>
          <span className={`ml-2 font-mono font-bold text-lg ${fetchRemaining <= 3 ? 'text-vermilion-600' : 'text-ink-950 dark:text-gray-100'}`}>
            {fetchRemaining}
          </span>
          <span className="text-ink-400 dark:text-gray-500"> / 10</span>
        </div>
      </>
    )
  }

  return (
    <>
      <div>
        <span className="text-ink-400 dark:text-gray-500">今日转换剩余</span>
        <span className={`ml-2 font-mono font-bold text-lg ${remaining <= 10 ? 'text-vermilion-600' : 'text-ink-950 dark:text-gray-100'}`}>
          {remaining}
        </span>
        <span className="text-ink-400 dark:text-gray-500"> / 100</span>
      </div>
      <div>
        <span className="text-ink-400 dark:text-gray-500">自动抓取剩余</span>
        <span className={`ml-2 font-mono font-bold text-lg ${fetchRemaining <= 3 ? 'text-vermilion-600' : 'text-ink-950 dark:text-gray-100'}`}>
          {fetchRemaining}
        </span>
        <span className="text-ink-400 dark:text-gray-500"> / 10</span>
      </div>
    </>
  )
}
