import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

export function getGoogleLoginUrl() {
  return `${API_BASE_URL}/auth/login`;
}

export async function fetchTasks() {
  const response = await api.get("/tasks");
  return response.data;
}

export async function createTask(task) {
  const response = await api.post("/tasks", task);
  return response.data;
}

export async function deleteTask(taskId) {
  await api.delete(`/tasks/${taskId}`);
}

export async function fetchCalendarBusy(days = 3) {
  const response = await api.get("/calendar/busy", {
    params: { days },
  });
  return response.data;
}

export async function generateSchedule(days = 3) {
  const response = await api.post("/schedule/generate", { days });
  return response.data;
}
