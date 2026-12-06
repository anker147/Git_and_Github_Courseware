import { STORAGE_KEY } from '../config'

/** 读取自动保存的会话；文件被移动或浏览器禁用存储时返回 null。 */
export function loadSession(): unknown {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function saveSession(text: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, text)
  } catch {
    // 存不下就算了，本次练习仍然可以继续
  }
}
