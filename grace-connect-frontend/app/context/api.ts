export const apiFetch = async (url: string, options: RequestInit = {}) => {
  const token = localStorage.getItem("token");

  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${url}`, {
    ...options,
    headers,
    credentials: "include", // Important for cookies / auth
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (res.status === 401) throw new Error("Please log in again to continue.");
    throw new Error(body?.error || `Request failed (${res.status}). Please try again.`);
  }

  return res.json();
};
