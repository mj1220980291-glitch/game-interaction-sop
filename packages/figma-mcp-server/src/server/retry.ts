/**
 * 发布后的「假死」重试。
 *
 * 真机现象：库刚发布完，Figma 后台还在同步，`importComponentByKeyAsync` 会卡住
 * 30–40 秒然后超时。这不是真的失败——等几秒再来一次就好（今天为此白跑了 3~4 轮：
 * 失败 → 人肉清残留 → 再跑）。所以这类超时统一重试，别让整轮渲染白费。
 */

/** 只有「连接类」错误才重试；「没发布」「找不到」这种重试也没用。 */
export function isTransientBridgeError(error: unknown): boolean {
  const message = String((error as Error)?.message ?? error ?? '');
  // `Connection replaced by same file reconnection`：同一个文件里有另一个插件实例
  // 接管了连接（网页端 + 桌面端插件版本不一致时最常见）。等一会儿重连就能过，
  // 不该整轮渲染作废（真机 2026-12-01：warmup 与 section.wrap 都栽在这句上）。
  return /timed out|timeout|Unable to establish connection|Connection closed|Connection replaced|ECONNRESET|EPIPE/i.test(
    message
  );
}

export interface RetryOptions {
  attempts?: number;
  delayMs?: number;
  log?: (message: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

export async function retryTransient<T>(
  fn: () => Promise<T>,
  opts: RetryOptions = {}
): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const delayMs = opts.delayMs ?? 4000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = opts.log ?? (() => {});

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !isTransientBridgeError(error)) throw error;
      log(
        `bridge hiccup (attempt ${attempt}/${attempts}): ` +
          `${(error as Error).message} — retrying in ${delayMs}ms`
      );
      await sleep(delayMs);
    }
  }
  throw lastError;
}
