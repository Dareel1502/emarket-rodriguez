import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import {
  signInUser,
  signUpUser,
  UserProfile,
  UserRole,
} from "../services/auth";

import { COLORS, RADII, SHADOWS } from "./theme";

type AuthModalProps = {
  visible: boolean;
  onClose: () => void;
  onSuccess: (profile: UserProfile) => void | Promise<void>;
};

type AuthMode = "login" | "signup";

const ROLE_OPTIONS: {
  id: UserRole;
  title: string;
  description: string;
}[] = [
  {
    id: "customer",
    title: "Customer",
    description: "Browse local products and place orders.",
  },
  {
    id: "seller",
    title: "Seller",
    description: "Manage your store, products, and orders.",
  },
  {
    id: "rider",
    title: "Delivery Driver",
    description: "Accept deliveries and deliver customer orders.",
  },
];

function RoleIcon({
  role,
  color,
  size = 25,
}: {
  role: UserRole;
  color: string;
  size?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {role === "customer" && (
        <>
          <Circle cx="12" cy="8" r="3.5" />
          <Path d="M4.5 20c.7-3.5 3.3-5.4 7.5-5.4s6.8 1.9 7.5 5.4" />
        </>
      )}

      {role === "seller" && (
        <>
          <Path d="M3 10.5 5 4h14l2 6.5" />
          <Path d="M3 10.5v9.2c0 .7.6 1.3 1.3 1.3h15.4c.7 0 1.3-.6 1.3-1.3v-9.2" />
          <Path d="M3 10.5c0 1.7 1.2 2.7 2.7 2.7s2.7-1 2.7-2.7c0 1.7 1.2 2.7 2.7 2.7s2.7-1 2.7-2.7c0 1.7 1.2 2.7 2.7 2.7s2.7-1 2.7-2.7" />
          <Path d="M9 21v-5.5h6V21" />
        </>
      )}

      {role === "rider" && (
        <>
          <Circle cx="6" cy="17.5" r="2.5" />
          <Circle cx="18" cy="17.5" r="2.5" />
          <Path d="m6 17.5 3.1-6h4.1l4.8 6" />
          <Path d="M9.1 11.5 7.7 8.8H5" />
          <Path d="M12.2 11.5 14 8.5h2.3" />
          <Path d="M13.2 8.5h3.1" />
        </>
      )}
    </Svg>
  );
}

function CloseIcon() {
  return (
    <Svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke={COLORS.textSecondary}
      strokeWidth={2}
      strokeLinecap="round"
    >
      <Path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  );
}

export function AuthModal({ visible, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [selectedRole, setSelectedRole] = useState<UserRole>("customer");

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (visible) {
      setErrorMessage("");
      setSubmitting(false);
    }
  }, [visible]);

  function switchMode(nextMode: AuthMode) {
    if (submitting) return;
    setMode(nextMode);
    setErrorMessage("");
  }

  function validateForm() {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      return "Please enter your email address.";
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return "Please enter a valid email address.";
    }

    if (!password) {
      return "Please enter your password.";
    }

    if (password.length < 6) {
      return "Your password must contain at least 6 characters.";
    }

    if (mode === "signup") {
      if (!fullName.trim()) {
        return "Please enter your full name.";
      }

      if (!phone.trim()) {
        return "Please enter your phone number.";
      }

      if (selectedRole === "seller" && !storeName.trim()) {
        return "Please enter your store name.";
      }
    }

    return "";
  }

  async function handleSubmit() {
    if (submitting) return;

    const validationError = validateForm();

    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setSubmitting(true);
    setErrorMessage("");

    try {
      let authenticatedProfile: UserProfile;

      if (mode === "login") {
        authenticatedProfile = await signInUser(
          email.trim().toLowerCase(),
          password,
        );
      } else {
        authenticatedProfile = await signUpUser({
          email: email.trim().toLowerCase(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim(),
          role: selectedRole,
          storeName: selectedRole === "seller" ? storeName.trim() : undefined,
        });
      }

      await onSuccess(authenticatedProfile);
      onClose();
    } catch (error: any) {
      setErrorMessage(
        error?.message || "Something went wrong. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function renderInput({
    label,
    value,
    onChangeText,
    placeholder,
    keyboardType = "default",
    autoCapitalize = "sentences",
    secureTextEntry = false,
    autoComplete,
    returnKeyType = "next",
  }: {
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    placeholder: string;
    keyboardType?: "default" | "email-address" | "phone-pad";
    autoCapitalize?: "none" | "sentences" | "words";
    secureTextEntry?: boolean;
    autoComplete?: "email" | "name" | "tel" | "password" | "new-password";
    returnKeyType?: "next" | "go" | "done";
  }) {
    return (
      <View style={styles.inputGroup}>
        <Text style={styles.inputLabel}>{label}</Text>

        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.textMuted}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          secureTextEntry={secureTextEntry}
          style={styles.input}
          editable={!submitting}
          selectionColor={COLORS.green}
          returnKeyType={returnKeyType}
        />
      </View>
    );
  }

  function handleDismiss() {
    if (!submitting) onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleDismiss}
          disabled={submitting}
          accessibilityRole="button"
          accessibilityLabel="Close sign in"
        />

        <KeyboardAvoidingView
          style={styles.keyboardContainer}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              <View style={styles.header}>
                <View style={styles.brandArea}>
                  <View style={styles.brandMark}>
                    <Text style={styles.brandMarkText}>e</Text>
                  </View>

                  <View>
                    <Text style={styles.brandName}>eMarket</Text>
                    <Text style={styles.brandLocation}>RODRIGUEZ, RIZAL</Text>
                  </View>
                </View>

                <Pressable
                  onPress={handleDismiss}
                  disabled={submitting}
                  hitSlop={10}
                  style={styles.closeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Close login"
                >
                  <CloseIcon />
                </Pressable>
              </View>

              <Text style={styles.eyebrow}>
                {mode === "login" ? "WELCOME BACK" : "JOIN THE LOCAL MARKET"}
              </Text>

              <Text style={styles.title}>
                {mode === "login"
                  ? "Sign in to eMarket"
                  : "Create your account"}
              </Text>

              <Text style={styles.subtitle}>
                {mode === "login"
                  ? "Sign in to continue. We'll open the correct workspace for your account."
                  : "Create an account to shop, manage a local store, or deliver orders."}
              </Text>

              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => switchMode("login")}
                  style={[
                    styles.modeButton,
                    mode === "login" && styles.modeButtonActive,
                  ]}
                  disabled={submitting}
                  accessibilityRole="button"
                  accessibilityState={{ selected: mode === "login" }}
                >
                  <Text
                    style={[
                      styles.modeButtonText,
                      mode === "login" && styles.modeButtonTextActive,
                    ]}
                  >
                    Log in
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => switchMode("signup")}
                  style={[
                    styles.modeButton,
                    mode === "signup" && styles.modeButtonActive,
                  ]}
                  disabled={submitting}
                  accessibilityRole="button"
                  accessibilityState={{ selected: mode === "signup" }}
                >
                  <Text
                    style={[
                      styles.modeButtonText,
                      mode === "signup" && styles.modeButtonTextActive,
                    ]}
                  >
                    Create account
                  </Text>
                </Pressable>
              </View>

              {mode === "login" ? (
                <View style={styles.loginNotice}>
                  <View style={styles.noticeIcon}>
                    <RoleIcon
                      role="customer"
                      color={COLORS.primary}
                      size={21}
                    />
                  </View>

                  <View style={styles.noticeCopy}>
                    <Text style={styles.noticeTitle}>
                      One login for every account
                    </Text>

                    <Text style={styles.noticeText}>
                      Customer, seller, and delivery driver accounts use the
                      same sign-in form. Your saved account role opens the
                      correct workspace automatically.
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.roleSection}>
                  <Text style={styles.sectionTitle}>
                    Choose your account type
                  </Text>

                  <Text style={styles.sectionSubtitle}>
                    Select how you want to use eMarket.
                  </Text>

                  <View style={styles.roleList}>
                    {ROLE_OPTIONS.map((role) => {
                      const active = selectedRole === role.id;

                      return (
                        <Pressable
                          key={role.id}
                          onPress={() => setSelectedRole(role.id)}
                          disabled={submitting}
                          style={[
                            styles.roleCard,
                            active && styles.roleCardActive,
                          ]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <View
                            style={[
                              styles.roleIconWrap,
                              active && styles.roleIconWrapActive,
                            ]}
                          >
                            <RoleIcon
                              role={role.id}
                              color={
                                active ? COLORS.primary : COLORS.textSecondary
                              }
                            />
                          </View>

                          <View style={styles.roleCopy}>
                            <Text
                              style={[
                                styles.roleTitle,
                                active && styles.roleTitleActive,
                              ]}
                            >
                              {role.title}
                            </Text>

                            <Text style={styles.roleDescription}>
                              {role.description}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.radioOuter,
                              active && styles.radioOuterActive,
                            ]}
                          >
                            {active && <View style={styles.radioInner} />}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {mode === "signup" &&
                renderInput({
                  label: "Full name",
                  value: fullName,
                  onChangeText: setFullName,
                  placeholder: "Enter your full name",
                  autoComplete: "name",
                  autoCapitalize: "words",
                })}

              {mode === "signup" &&
                renderInput({
                  label: "Phone number",
                  value: phone,
                  onChangeText: setPhone,
                  placeholder: "09XX XXX XXXX",
                  keyboardType: "phone-pad",
                  autoCapitalize: "none",
                  autoComplete: "tel",
                })}

              {mode === "signup" && selectedRole === "seller" && (
                <View>
                  {renderInput({
                    label: "Store name",
                    value: storeName,
                    onChangeText: setStoreName,
                    placeholder: "Enter your store name",
                    autoCapitalize: "words",
                  })}

                  <Text style={styles.helperText}>
                    This name will appear on your marketplace store listing.
                  </Text>
                </View>
              )}

              {renderInput({
                label: "Email address",
                value: email,
                onChangeText: setEmail,
                placeholder: "you@example.com",
                keyboardType: "email-address",
                autoCapitalize: "none",
                autoComplete: "email",
              })}

              <View style={styles.inputGroup}>
                <View style={styles.passwordLabelRow}>
                  <Text style={styles.inputLabel}>Password</Text>

                  <Pressable
                    onPress={() => setShowPassword((value) => !value)}
                    disabled={submitting}
                    hitSlop={8}
                    style={styles.showPasswordButton}
                  >
                    <Text style={styles.showPasswordText}>
                      {showPassword ? "Hide" : "Show"}
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete={mode === "login" ? "password" : "new-password"}
                  style={styles.input}
                  editable={!submitting}
                  selectionColor={COLORS.green}
                  onSubmitEditing={handleSubmit}
                  returnKeyType="go"
                />

                {mode === "signup" && (
                  <Text style={styles.helperText}>
                    Use at least 6 characters for your password.
                  </Text>
                )}
              </View>

              {errorMessage ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorTitle}>
                    Please check your details
                  </Text>
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={handleSubmit}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.submitButton,
                  pressed && !submitting && styles.submitButtonPressed,
                  submitting && styles.submitButtonDisabled,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.submitButtonText}>
                    {mode === "login" ? "Sign in" : "Create account"}
                  </Text>
                )}
              </Pressable>

              <Text style={styles.bottomNote}>
                By continuing, you agree to use eMarket responsibly and provide
                accurate account information.
              </Text>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(10,24,17,0.60)",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 20,
  },

  keyboardContainer: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },

  modalCard: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "96%",
    backgroundColor: COLORS.surface,
    borderRadius: 25,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.75)",
    ...SHADOWS.floating,
  },

  scrollContent: {
    paddingHorizontal: 21,
    paddingTop: 20,
    paddingBottom: 25,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 22,
  },

  brandArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  brandMarkText: {
    color: COLORS.white,
    fontSize: 27,
    fontWeight: "900",
    lineHeight: 31,
  },

  brandName: {
    color: COLORS.primary,
    fontSize: 17,
    fontWeight: "900",
  },

  brandLocation: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
    marginTop: 2,
  },

  closeButton: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },

  eyebrow: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 8,
  },

  title: {
    color: COLORS.text,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "900",
    letterSpacing: -0.6,
  },

  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
    marginBottom: 19,
  },

  modeSwitch: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    backgroundColor: COLORS.background,
    marginBottom: 18,
  },

  modeButton: {
    flex: 1,
    minHeight: 45,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    paddingHorizontal: 8,
  },

  modeButtonActive: {
    backgroundColor: COLORS.surface,
    ...SHADOWS.card,
  },

  modeButtonText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "800",
  },

  modeButtonTextActive: {
    color: COLORS.primary,
  },

  loginNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.lg,
    padding: 13,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: "#D5E9DA",
  },

  noticeIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 11,
  },

  noticeCopy: {
    flex: 1,
    minWidth: 0,
  },

  noticeTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
  },

  noticeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  roleSection: {
    marginBottom: 17,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
  },

  sectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 11,
  },

  roleList: {
    gap: 9,
  },

  roleCard: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: 11,
  },

  roleCardActive: {
    borderColor: COLORS.green,
    backgroundColor: COLORS.primaryLight,
  },

  roleIconWrap: {
    width: 45,
    height: 45,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceSoft,
  },

  roleIconWrapActive: {
    backgroundColor: "#D7EBDD",
  },

  roleCopy: {
    flex: 1,
    minWidth: 0,
  },

  roleTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
  },

  roleTitleActive: {
    color: COLORS.primary,
  },

  roleDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },

  radioOuter: {
    width: 21,
    height: 21,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },

  radioOuterActive: {
    borderColor: COLORS.green,
  },

  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: COLORS.green,
  },

  inputGroup: {
    marginBottom: 13,
  },

  inputLabel: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 7,
  },

  input: {
    minHeight: 51,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: RADII.md,
    backgroundColor: COLORS.background,
    paddingHorizontal: 13,
    color: COLORS.text,
    fontSize: 14,
  },

  helperText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },

  passwordLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  showPasswordButton: {
    minHeight: 35,
    justifyContent: "center",
    paddingHorizontal: 8,
  },

  showPasswordText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "900",
  },

  errorBox: {
    backgroundColor: COLORS.dangerSoft,
    borderColor: "#F0CDCA",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: 12,
    marginTop: 2,
    marginBottom: 14,
  },

  errorTitle: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: "900",
  },

  errorText: {
    color: "#8F3C3C",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  submitButton: {
    minHeight: 53,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },

  submitButtonPressed: {
    backgroundColor: COLORS.primaryDark,
    transform: [{ scale: 0.99 }],
  },

  submitButtonDisabled: {
    opacity: 0.65,
  },

  submitButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "900",
  },

  bottomNote: {
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 15,
  },
});
