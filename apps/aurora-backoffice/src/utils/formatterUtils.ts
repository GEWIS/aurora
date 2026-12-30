function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${hours.toString()}:${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function formatTrackTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

function formatExactTrackTime(ms: number): string {
  const fraction = (ms % 1000).toString().padStart(3, '0').replace(/0+$/, '');
  return formatTrackTime(ms) + (fraction && `.${fraction}`);
}

function parseTrackTime(value: string): number | undefined {
  const match = /^(\d+):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(value.trim());
  if (!match) return undefined;
  const [, minutes, seconds, fraction = ''] = match;
  return Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, '0'));
}

export { formatDuration, formatExactTrackTime, formatTrackTime, parseTrackTime };
