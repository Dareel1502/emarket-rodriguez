import { supabase } from "../lib/supabase";

export type AppNotification = {
  id: string;
  user_id: string;
  notification_type: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
};

const NOTIFICATION_COLUMNS =
  "id, user_id, notification_type, title, message, created_at, read_at";

// GET ALL NOTIFICATIONS FOR THE SIGNED-IN USER
export async function fetchNotifications(
  userId: string,
): Promise<AppNotification[]> {
  if (!userId) return [];

  const { data, error } = await supabase
    .from("notifications")
    .select(NOTIFICATION_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []) as AppNotification[];
}

// CREATE A NOTIFICATION
export async function createNotification(params: {
  userId: string;
  notificationType: string;
  title: string;
  message: string;
}): Promise<AppNotification> {
  const { data, error } = await supabase
    .from("notifications")
    .insert({
      user_id: params.userId,
      notification_type: params.notificationType,
      title: params.title,
      message: params.message,
    })
    .select(NOTIFICATION_COLUMNS)
    .single();

  if (error) throw new Error(error.message);

  return data as AppNotification;
}

// MARK ONE NOTIFICATION AS READ
export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({
      read_at: new Date().toISOString(),
    })
    .eq("id", notificationId)
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}

// MARK ALL NOTIFICATIONS AS READ
export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({
      read_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .is("read_at", null);

  if (error) throw new Error(error.message);
}

// DELETE ALL NOTIFICATIONS FOR THIS USER ONLY
export async function deleteAllNotifications(userId: string): Promise<void> {
  if (!userId) throw new Error("User account not found.");

  const { error } = await supabase
    .from("notifications")
    .delete()
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}
