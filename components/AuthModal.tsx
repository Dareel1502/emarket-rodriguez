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
  View,
} from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import {
  signInUser,
  signUpUser,
  UserProfile,
  UserRole,
} from "../services/auth";

type AuthModalProps = {
  visible: boolean;
  onClose: () => void;
  onSuccess: (profile: UserProfile) => void | Promise<void>;
};

type AuthMode = "login" | "signup";

const COLORS = {
  primary: "#123D2B",
  primaryDark: "#0B2D20",
  primaryLight: "#E8F4EC",
  green: "#267447",
  background: "#F6F7F3",
  surface: "#FFFFFF",
  text: "#19251D",
  secondary: "#64736A",
  muted: "#94A198",
  border: "#E5EAE4",
  danger: "#D94848",
  dangerSoft: "#FCE9E7",
};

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
      stroke={COLORS.secondary}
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
    setMode(nextMode);
    setErrorMessage("");
  }

  function validateForm() {
    const cleanEmail = email.trim();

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
        // The saved Supabase profile determines the user's role.
        // Existing users do not need to choose their role again.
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
  }: {
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    placeholder: string;
    keyboardType?: "default" | "email-address" | "phone-pad";
    autoCapitalize?: "none" | "sentences" | "words";
    secureTextEntry?: boolean;
    autoComplete?: "email" | "name" | "tel" | "password" | "new-password";
  }) {
    return (
      <View style={styles.inputGroup}>
        <Text style={styles.inputLabel}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.muted}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          secureTextEntry={secureTextEntry}
          style={styles.input}
          editable={!submitting}
          selectionColor={COLORS.green}
        />
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          disabled={submitting}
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
                <View style={styles.brandMark}>
                  <Text style={styles.brandMarkText}>e</Text>
                </View>

                <Pressable
                  onPress={onClose}
                  disabled={submitting}
                  hitSlop={10}
                  style={styles.closeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Close login"
                >
                  <CloseIcon />
                </Pressable>
              </View>

              <Text style={styles.eyebrow}>EMARKET • RODRIGUEZ, RIZAL</Text>

              <Text style={styles.title}>
                {mode === "login" ? "Welcome back" : "Create your account"}
              </Text>

              <Text style={styles.subtitle}>
                {mode === "login"
                  ? "Sign in to continue. We'll take you to the right workspace automatically."
                  : "Join your local marketplace and get started with eMarket."}
              </Text>

              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => switchMode("login")}
                  style={[
                    styles.modeButton,
                    mode === "login" && styles.modeButtonActive,
                  ]}
                  disabled={submitting}
                >
                  <Text
                    style={[
                      styles.modeButtonText,
                      mode === "login" && styles.modeButtonTextActive,
                    ]}
                  >
                    Log In
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => switchMode("signup")}
                  style={[
                    styles.modeButton,
                    mode === "signup" && styles.modeButtonActive,
                  ]}
                  disabled={submitting}
                >
                  <Text
                    style={[
                      styles.modeButtonText,
                      mode === "signup" && styles.modeButtonTextActive,
                    ]}
                  >
                    Create Account
                  </Text>
                </Pressable>
              </View>

              {mode === "login" ? (
                <View style={styles.loginNotice}>
                  <View style={styles.noticeIcon}>
                    <RoleIcon
                      role="customer"
                      color={COLORS.primary}
                      size={19}
                    />
                  </View>
                  <View style={styles.noticeCopy}>
                    <Text style={styles.noticeTitle}>
                      One login for every account
                    </Text>
                    <Text style={styles.noticeText}>
                      Customer, seller, and driver accounts all use the same
                      sign-in form. Your saved account role opens the correct
                      dashboard.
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
                              color={active ? COLORS.primary : COLORS.secondary}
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
                <View style={styles.storeField}>
                  {renderInput({
                    label: "Store name",
                    value: storeName,
                    onChangeText: setStoreName,
                    placeholder: "Enter your store name",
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
                  placeholderTextColor={COLORS.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete={mode === "login" ? "password" : "new-password"}
                  style={styles.input}
                  editable={!submitting}
                  selectionColor={COLORS.green}
                  onSubmitEditing={handleSubmit}
                  returnKeyType="go"
                />
              </View>

              {errorMessage ? (
                <View style={styles.errorBox}>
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
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitButtonText}>
                    {mode === "login" ? "Sign In" : "Create Account"}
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
    backgroundColor: "rgba(10, 24, 17, 0.56)",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 22,
  },
  keyboardContainer: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCard: {
    width: "100%",
    maxWidth: 470,
    maxHeight: "94%",
    backgroundColor: COLORS.surface,
    borderRadius: 25,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.75)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.18,
    shadowRadius: 25,
    elevation: 14,
  },
  scrollContent: {
    paddingHorizontal: 23,
    paddingTop: 21,
    paddingBottom: 24,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 21,
  },
  brandMark: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "900",
    lineHeight: 30,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: {
    color: COLORS.text,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.7,
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
    marginBottom: 20,
  },
  modeSwitch: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 13,
    backgroundColor: COLORS.background,
    marginBottom: 19,
  },
  modeButton: {
    flex: 1,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingHorizontal: 8,
  },
  modeButtonActive: {
    backgroundColor: COLORS.surface,
    shadowColor: "#163D2B",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  modeButtonText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: "700",
  },
  modeButtonTextActive: {
    color: COLORS.primary,
  },
  loginNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: COLORS.primaryLight,
    borderRadius: 15,
    padding: 13,
    marginBottom: 19,
    borderWidth: 1,
    borderColor: "#D5E9DA",
  },
  noticeIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  noticeCopy: {
    flex: 1,
    minWidth: 0,
  },
  noticeTitle: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 3,
  },
  noticeText: {
    color: "#52665A",
    fontSize: 11,
    lineHeight: 17,
  },
  roleSection: {
    marginBottom: 17,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  sectionSubtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 3,
    marginBottom: 12,
  },
  roleList: {
    gap: 9,
  },
  roleCard: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 75,
    padding: 11,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#FFFFFF",
  },
  roleCardActive: {
    borderColor: COLORS.green,
    backgroundColor: "#F2F8F3",
  },
  roleIconWrap: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 11,
  },
  roleIconWrapActive: {
    backgroundColor: "#DDEFE2",
  },
  roleCopy: {
    flex: 1,
    minWidth: 0,
  },
  roleTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 3,
  },
  roleTitleActive: {
    color: COLORS.primary,
  },
  roleDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 16,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#C9D2CA",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  radioOuterActive: {
    borderColor: COLORS.green,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.green,
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 7,
  },
  input: {
    width: "100%",
    height: 49,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#FFFFFF",
    color: COLORS.text,
    fontSize: 13,
  },
  passwordLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  showPasswordText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 7,
  },
  storeField: {
    marginBottom: 1,
  },
  helperText: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: -8,
    marginBottom: 13,
  },
  errorBox: {
    padding: 11,
    borderRadius: 11,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: "#F4CECA",
    marginBottom: 13,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
  },
  submitButton: {
    minHeight: 51,
    backgroundColor: COLORS.primary,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 3,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 9,
    elevation: 3,
  },
  submitButtonPressed: {
    backgroundColor: COLORS.primaryDark,
    transform: [{ scale: 0.99 }],
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  bottomNote: {
    textAlign: "center",
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 15,
    paddingHorizontal: 5,
  },
});
