import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import AppModal from '../ui/AppModal';
import PrimaryButton from '../ui/PrimaryButton';
import { useTheme } from '../../contexts/ThemeContext';
import { modalStyles } from './styles';

export default function ConfirmarModificacionModal({ visible, guardando, onClose, onConfirmar }: {
  visible: boolean;
  guardando: boolean;
  onClose: () => void;
  onConfirmar: () => void;
}) {
  const { colors } = useTheme();
  return (
    <AppModal visible={visible} onRequestClose={() => !guardando && onClose()} style={modalStyles.confirmContent}>
      <MaterialCommunityIcons name="alert" size={44} color="#e67e22" />
      <Text style={[modalStyles.title, { color: colors.text }]}>Modificar lote</Text>
      <Text style={[modalStyles.message, { color: colors.text + 'cc' }]}>
        Esta acción modificará la información del lote ¿Estás seguro?
      </Text>
      <View style={modalStyles.buttons}>
        <PrimaryButton variant="outline" label="Cancelar" onPress={onClose} disabled={guardando} style={{ flex: 1 }} />
        <PrimaryButton label={guardando ? 'Guardando...' : 'Sí, modificar'} onPress={onConfirmar} disabled={guardando} style={{ flex: 1 }} />
      </View>
    </AppModal>
  );
}
