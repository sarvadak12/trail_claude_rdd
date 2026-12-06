// Keeps the RoadWatch login token in the browser and tells the app when it changes.
// The token comes from the Python backend (POST /api/auth/login).

const KEY = "roadwatch_token";
const EVENT = "roadwatch-auth-changed";

export function getToken() {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) window.localStorage.setItem(KEY, token);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the user stays signed in until the page reloads */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onTokenChange(callback) {
  const handler = () => callback(getToken());
  window.addEventListener(EVENT, handler);
  window.addEventListener("storage", handler); // other tabs
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
