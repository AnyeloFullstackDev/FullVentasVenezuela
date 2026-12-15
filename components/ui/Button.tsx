import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import { Colors, Radius } from '@/constants/colors';

type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'outline';

type Props = Omit<PressableProps, 'style'> & {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export default function Button({
  title,
  variant = 'primary',
  loading = false,
  disabled,
  style,
  ...rest
}: Props) {
  const isButtonDisabled = Boolean(disabled || loading);

  const indicatorColor =
    variant === 'primary'
      ? Colors.onPrimary
      : variant === 'accent'
        ? Colors.onAccent
        : variant === 'danger'
          ? Colors.onDanger
          : Colors.primary;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && !isButtonDisabled && pressedStyles[variant],
        isButtonDisabled && styles.disabled,
        style,
      ]}
      disabled={isButtonDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isButtonDisabled, busy: loading }}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={indicatorColor} />
      ) : (
        <Text style={[styles.text, textStyles[variant]]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    width: '100%',
  },
  primary: {
    backgroundColor: Colors.primary,
  },
  secondary: {
    backgroundColor: Colors.secondarySoft,
    borderWidth: 1,
    borderColor: Colors.secondary,
  },
  accent: {
    backgroundColor: Colors.accent,
  },
  danger: {
    backgroundColor: Colors.danger,
  },
  outline: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  disabled: {
    opacity: 0.48,
  },
  text: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
});

const pressedStyles = StyleSheet.create({
  primary: {
    backgroundColor: Colors.primaryPressed,
  },
  secondary: {
    backgroundColor: Colors.primarySoft,
  },
  accent: {
    backgroundColor: Colors.accentPressed,
  },
  danger: {
    backgroundColor: Colors.dangerPressed,
  },
  outline: {
    backgroundColor: Colors.surfaceSubtle,
  },
});

const textStyles = StyleSheet.create({
  primary: {
    color: Colors.onPrimary,
  },
  secondary: {
    color: Colors.primary,
  },
  accent: {
    color: Colors.onAccent,
  },
  danger: {
    color: Colors.onDanger,
  },
  outline: {
    color: Colors.textPrimary,
  },
});
