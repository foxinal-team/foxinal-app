/** Auth / host-key failures should not burn the auto-reconnect budget. */
export function isNonRetryableSshDisconnect(message: string): boolean {
  return /host key verification failed|permission denied|authentication failed|too many authentication failures/i.test(
    message,
  );
}
