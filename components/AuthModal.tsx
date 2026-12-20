import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  signInUser,
  signUpUser,
  UserProfile,
  UserRole,
} from "../services/auth";

type Props = {
  visible: boolean;
  onClose: () => void;
  onSuccess: (profile: UserProfile) => void;
};

const ROLE_OPTIONS: { label: string; value: UserRole; hint: string }[] = [
  {
    label: "Consumer",
    value: "customer",
    hint: "Browse & order from local stalls",
  },
  {
    label: "Seller",
    value: "seller",
    hint: "Post products & manage your store",
  },
  {
    label: "Delivery",
    value: "rider",
    hint: "Pick up orders & deliver to buyers",
  },
];

export function AuthModal({ visible, onClose, onSuccess }: Props) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [role, setRole] = useState<UserRole>("customer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Missing info", "Please enter your email and password.");
      return;
    }

    if (mode === "signup" && (!fullName.trim() || !phone.trim())) {
      Alert.alert(
        "Missing info",
        "Please enter your full name and phone number.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const profile =
        mode === "login"
          ? await signInUser(email.trim(), password)
          : await signUpUser({
              email: email.trim(),
              password,
              fullName,
              phone,
              role,
              storeName,
            });

      onSuccess(profile);
      onClose();
    } catch (err: any) {
      Alert.alert("Authentication failed", err.message || "Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const activeHint = ROLE_OPTIONS.find((r) => r.value === role)?.hint;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>
          {mode === "login" ? "Log In to eMarket" : "Create eMarket Account"}
        </Text>

        {/* Mode Switcher */}
        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeBtn, mode === "login" && styles.modeBtnActive]}
            onPress={() => setMode("login")}
          >
            <Text
              style={[
                styles.modeText,
                mode === "login" && styles.modeTextActive,
              ]}
            >
              Log In
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, mode === "signup" && styles.modeBtnActive]}
            onPress={() => setMode("signup")}
          >
            <Text
              style={[
                styles.modeText,
                mode === "signup" && styles.modeTextActive,
              ]}
            >
              Sign Up
            </Text>
          </TouchableOpacity>
        </View>

        {/* 3 Role Categories */}
        <Text style={styles.label}>Account Category</Text>
        <View style={styles.roleRow}>
          {ROLE_OPTIONS.map((opt) => {
            const active = role === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[styles.roleChip, active && styles.roleChipActive]}
                onPress={() => setRole(opt.value)}
              >
                <Text
                  style={[styles.roleText, active && styles.roleTextActive]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.hint}>{activeHint}</Text>

        {/* Sign Up Extra Fields */}
        {mode === "signup" && (
          <>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Juan Dela Cruz"
              value={fullName}
              onChangeText={setFullName}
            />

            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              style={styles.input}
              placeholder="0917 000 0000"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            {role === "seller" && (
              <>
                <Text style={styles.label}>Store / Stall Name</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g., Aling Nena Meat Shop"
                  value={storeName}
                  onChangeText={setStoreName}
                />
              </>
            )}
          </>
        )}

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          placeholder="At least 6 characters"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <TouchableOpacity
          style={styles.submitBtn}
          onPress={handleSubmit}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitText}>
              {mode === "login" ? "Log In" : "Sign Up"}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={onClose}
          disabled={submitting}
        >
          <Text style={styles.cancelText}>Close</Text>
        </TouchableOpacity>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingTop: 48,
    backgroundColor: "#f8fafc",
    flexGrow: 1,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 16,
  },
  modeRow: {
    flexDirection: "row",
    backgroundColor: "#e2e8f0",
    borderRadius: 10,
    padding: 4,
    marginBottom: 18,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  modeBtnActive: { backgroundColor: "#ffffff" },
  modeText: { color: "#475569", fontWeight: "600" },
  modeTextActive: { color: "#15803d" },
  label: { fontSize: 13, fontWeight: "600", color: "#334155", marginBottom: 6 },
  roleRow: { flexDirection: "row", gap: 8, marginBottom: 6 },
  roleChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
  },
  roleChipActive: { backgroundColor: "#16a34a" },
  roleText: { color: "#334155", fontWeight: "600", fontSize: 13 },
  roleTextActive: { color: "#ffffff" },
  hint: { fontSize: 12, color: "#64748b", marginBottom: 16 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  submitBtn: {
    backgroundColor: "#16a34a",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  submitText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  cancelBtn: { paddingVertical: 12, alignItems: "center", marginTop: 8 },
  cancelText: { color: "#64748b", fontWeight: "600" },
});
