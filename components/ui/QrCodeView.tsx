import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { toQR } from 'toqr';
import { Colors, Radius } from '@/constants/colors';

type Props = {
  value: string;
  size?: number;
};

/**
 * Renderiza un Código QR estándar (ISO/IEC 18004) 100% offline usando Views nativos,
 * compatible con Android, iOS y Web sin dependencias nativas adicionales.
 */
export default function QrCodeView({ value, size = 216 }: Props) {
  const { rows, side } = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      return { rows: [] as number[][], side: 0 };
    }
    const matrix = toQR(trimmed);
    const n = Math.round(Math.sqrt(matrix.length));
    const grid: number[][] = [];
    for (let r = 0; r < n; r++) {
      const row: number[] = [];
      for (let c = 0; c < n; c++) {
        row.push(matrix[r * n + c] ? 1 : 0);
      }
      grid.push(row);
    }
    return { rows: grid, side: n };
  }, [value]);

  if (side === 0) {
    return (
      <View style={[styles.fallback, { width: size, height: size }]}>
        <Text style={styles.fallbackText}>Sin enlace para QR</Text>
      </View>
    );
  }

  // Quiet zone de 2 módulos alrededor para escaneo inmediato en cualquier cámara
  const quietModules = 2;
  const totalModules = side + quietModules * 2;
  const cellSize = Math.floor(size / totalModules);
  const actualBox = cellSize * side;
  const paddingPx = cellSize * quietModules;

  return (
    <View
      style={[
        styles.wrapper,
        {
          padding: paddingPx,
          width: actualBox + paddingPx * 2,
          height: actualBox + paddingPx * 2,
        },
      ]}
      accessibilityRole="image"
      accessibilityLabel={`Código QR para ${value}`}
    >
      <View style={{ width: actualBox, height: actualBox }}>
        {rows.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((cell, cIdx) => (
              <View
                key={cIdx}
                style={{
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: cell === 1 ? Colors.textPrimary : Colors.surface,
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
  },
  fallback: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackText: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
});
