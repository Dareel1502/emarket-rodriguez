import { supabase } from "../lib/supabase";

export type UserRole = "customer" | "seller" | "rider";

export type UserProfile = {
  id: string;
  full_name: string;
  phone: string;
  role: UserRole;
};

export async function signUpUser(params: {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  role: UserRole;
  storeName?: string;
}): Promise<UserProfile> {
  const { email, password, fullName, phone, role, storeName } = params;

  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw new Error(error.message);

  const userId = data.user?.id;
  if (!userId) {
    throw new Error(
      "Account created. If email confirmation is on, please verify your email.",
    );
  }

  const { error: profileError } = await supabase.from("profiles").insert({
    id: userId,
    full_name: fullName.trim(),
    phone: phone.trim(),
    role,
  });
  if (profileError) throw new Error(profileError.message);

  if (role === "seller") {
    const { error: storeError } = await supabase.from("stores").insert({
      owner_id: userId,
      name: storeName?.trim() || `${fullName.trim()}'s Stall`,
      is_open: true,
    });
    if (storeError) throw new Error(storeError.message);
  }

  return { id: userId, full_name: fullName.trim(), phone: phone.trim(), role };
}

export async function signInUser(
  email: string,
  password: string,
): Promise<UserProfile> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw new Error(error.message);

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role")
    .eq("id", data.user.id)
    .single();

  if (profileError || !profile) {
    throw new Error("Account found, but profile could not be loaded.");
  }

  return profile as UserProfile;
}

export async function fetchCurrentProfile(): Promise<UserProfile | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role")
    .eq("id", userId)
    .single();

  return (profile as UserProfile) ?? null;
}

export async function signOutUser() {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}
