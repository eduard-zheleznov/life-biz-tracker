const SNAPSHOT_PREFIX = "life-biz-tracker:snapshot";
const SNAPSHOT_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function hasWindow() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function buildOfflineSnapshotKey({ userId = "guest", workspace, period = "day", businessId = "default" }) {
  return [SNAPSHOT_PREFIX, userId, workspace, businessId, period].join(":");
}

export function saveOfflineSnapshot(key, data) {
  if (!hasWindow() || !key) {
    return;
  }

  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        savedAt: new Date().toISOString(),
        data,
      }),
    );
  } catch (error) {
    console.warn("Failed to persist offline snapshot", error);
  }
}

export function readOfflineSnapshot(key) {
  if (!hasWindow() || !key) {
    return null;
  }

  try {
    const rawValue = window.localStorage.getItem(key);
    if (!rawValue) {
      return null;
    }

    const parsedValue = JSON.parse(rawValue);
    if (!parsedValue?.savedAt || !parsedValue?.data) {
      return null;
    }

    const snapshotAge = Date.now() - new Date(parsedValue.savedAt).getTime();
    if (Number.isNaN(snapshotAge) || snapshotAge > SNAPSHOT_TTL_MS) {
      window.localStorage.removeItem(key);
      return null;
    }

    return parsedValue;
  } catch (error) {
    console.warn("Failed to read offline snapshot", error);
    return null;
  }
}
