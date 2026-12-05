import { StyleSheet } from 'react-native';
import { fuentes } from '../../lib/tipografia';

export const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  pageTitle: {
    fontWeight: 'bold',
    textAlign: 'center',
    fontSize: fuentes.display,
    marginBottom: 20,
  },
  tarjeta: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 14,
    width: '100%',
    marginBottom: 14,
    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
    elevation: 2,
  },
  tarjetaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fechaBadge: {
    width: 48,
    height: 54,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fechaDia: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    lineHeight: 22,
  },
  fechaMes: {
    fontSize: fuentes.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  headerInfo: {
    flex: 1,
  },
  tarjetaTitulo: {
    fontSize: fuentes.bodyLg,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: fuentes.caption,
    marginTop: 2,
  },
  metricasRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metrica: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  canalesBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricaValor: {
    fontSize: fuentes.body,
    fontWeight: 'bold',
    marginTop: 2,
  },
  metricaValorSmall: {
    fontSize: fuentes.small,
    fontWeight: 'bold',
    marginTop: 2,
    maxWidth: '100%',
  },
  metricaLabel: {
    fontSize: fuentes.caption,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  progresoContainer: {
    gap: 6,
  },
  progresoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progresoLabel: {
    fontSize: fuentes.caption,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  progresoValor: {
    fontSize: fuentes.small,
    fontWeight: 'bold',
  },
  progresoBar: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progresoFill: {
    height: '100%',
    borderRadius: 4,
  },
  progresoCompletoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  progresoCompleto: {
    fontSize: fuentes.caption,
    fontWeight: '700',
  },
  tarjetaFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 12,
  },
  footerText: {
    fontSize: fuentes.small,
    fontWeight: '600',
  },
  footerTotal: {
    fontSize: fuentes.body,
    fontWeight: 'bold',
  },
  notasContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  capturaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 12,
  },
  capturaText: {
    flex: 1,
    fontSize: fuentes.small,
    fontWeight: '600',
  },
  notasText: {
    flex: 1,
    fontSize: fuentes.small,
    fontStyle: 'italic',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 10,
    marginBottom: 14,
  },
  backButtonText: {
    fontSize: fuentes.small,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  canalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  modificarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    alignSelf: 'flex-end',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
  },
  modificarBtnText: {
    color: '#fff',
    fontSize: fuentes.body,
    fontWeight: 'bold',
  },
  canalLabel: {
    fontSize: fuentes.small,
    fontWeight: '600',
  },
  canalInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    minWidth: 110,
  },
  canalInputReadonly: {
    backgroundColor: '#c8c8c8',
  },
  canalInput: {
    flex: 1,
    fontSize: fuentes.body,
    fontWeight: '700',
    paddingVertical: 8,
  },
  canalUnit: {
    fontSize: fuentes.caption,
    fontWeight: '600',
    marginLeft: 4,
  },
});

export const modalStyles = StyleSheet.create({
  content: {
    borderRadius: 20,
    padding: 24,
    gap: 10,
    alignItems: 'center',
    maxHeight: '90%',
  },
  confirmContent: {
    width: '80%',
    maxWidth: 360,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  title: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: fuentes.small,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: fuentes.body,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 8,
  },
  lista: {
    width: '100%',
    maxHeight: 360,
  },
  listaContent: {
    gap: 10,
    paddingVertical: 4,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 8,
  },
});
