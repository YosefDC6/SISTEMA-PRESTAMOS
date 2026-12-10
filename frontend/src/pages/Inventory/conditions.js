export const CONDITIONS = [
  { value: 'good', label: 'Bueno', badge: 'available' },
  { value: 'fair', label: 'Regular', badge: 'review' },
  { value: 'damaged', label: 'Dañado', badge: 'out_of_service' },
  { value: 'retired', label: 'De baja', badge: 'default' },
];
export const conditionOf = (v) => CONDITIONS.find((c) => c.value === v) || CONDITIONS[0];
