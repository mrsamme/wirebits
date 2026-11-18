// Session boundary: auth is an httpOnly cookie the backend owns; the frontend's one
// duty is wiping the react-query cache so one account's data never renders for the next.
import { queryClient } from "./queryClient";
import { apiPost } from "./api";

// Call after every successful login/signup.
export function beginSession(): void {
  localStorage.removeItem("wb_acting_id");
  localStorage.removeItem("wb_acting_name");
  queryClient.clear();
}

// Call from every sign-out control; the hard redirect resets all in-memory state.
export async function endSession(redirectTo: string = "/login"): Promise<void> {
  try {
    await apiPost("/auth/logout");
  } finally {
    localStorage.removeItem("wb_acting_id");
    localStorage.removeItem("wb_acting_name");
    queryClient.clear();
    window.location.assign(redirectTo);
  }
}

// Owner switches into a linked kiosk (or back with null); hard reload so no cached data crosses kiosks.
export function setActingKiosk(kiosk: { id: string; name: string } | null, redirectTo = "/"): void {
  if (kiosk) {
    localStorage.setItem("wb_acting_id", kiosk.id);
    localStorage.setItem("wb_acting_name", kiosk.name);
  } else {
    localStorage.removeItem("wb_acting_id");
    localStorage.removeItem("wb_acting_name");
  }
  queryClient.clear();
  window.location.assign(redirectTo);
}

export function actingKiosk(): { id: string; name: string } | null {
  const id = localStorage.getItem("wb_acting_id");
  return id ? { id, name: localStorage.getItem("wb_acting_name") ?? "" } : null;
}
