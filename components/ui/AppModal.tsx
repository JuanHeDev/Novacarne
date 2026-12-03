import { ReactNode } from 'react';
import { DimensionValue, Modal, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';

type AppModalProps = {
  visible: boolean;
  onRequestClose?: () => void;
  width?: DimensionValue;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

// Modal estándar de la app: overlay oscuro + tarjeta con el color de superficie del tema.
export default function AppModal({ visible, onRequestClose, width, style, children }: AppModalProps) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: colors.card, width }, style]}>{children}</View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    borderRadius: 20,
    padding: 24,
    gap: 10,
    alignItems: 'stretch',
    maxHeight: '90%',
  },
});
