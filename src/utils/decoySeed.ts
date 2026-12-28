import type { PasswordEntryPayload } from '../types/vault';

export interface DecoyDocumentSeed {
  name: string;
  mimeType: string;
  content: string;
  folderName?: string;
}

export const DECOY_FOLDER_NAMES = [
  'Recibos viejos',
  'Notas del súper',
];

export const DECOY_DOCUMENTS: DecoyDocumentSeed[] = [
  {
    name: 'Lista_super_marzo.txt',
    mimeType: 'text/plain',
    content: [
      'Pendientes de despensa',
      '',
      '- Arroz blanco (1 kg)',
      '- Frijol negro (2 bolsas)',
      '- Papel de cocina',
      '- Detergente líquido',
      '- Manzanas verdes',
      '- Leche deslactosada',
      '- Pan integral',
    ].join('\n'),
  },
  {
    name: 'Horarios_autobuses_2024.txt',
    mimeType: 'text/plain',
    content: [
      'Referencia de salidas (horario anterior)',
      '',
      'Lunes a Viernes: 06:45, 07:30, 08:15, 09:00',
      'Sábado: 08:00, 10:30, 13:00',
      'Nota: confirmar si cambiaron las paradas de la esquina.',
    ].join('\n'),
  },
  {
    name: 'Receta_sopa_verduras.txt',
    mimeType: 'text/plain',
    content: [
      'Sopa sencilla de verduras',
      '',
      'Ingredientes:',
      '2 zanahorias, 1 calabaza, 1 papa mediana, rama de apio,',
      'agua suficiente y sal al gusto.',
      '',
      'Hervir 25 minutos a fuego medio.',
    ].join('\n'),
  },
  {
    name: 'Borrador_correo_sin_terminar.txt',
    mimeType: 'text/plain',
    content: [
      'Hola,',
      '',
      'Te escribo para preguntar si la reunión del jueves se mantiene igual.',
      'Avísame cuando puedas.',
      '',
      'Saludos.',
    ].join('\n'),
  },
  {
    name: 'Manual_lavadora_notas.txt',
    mimeType: 'text/plain',
    folderName: 'Recibos viejos',
    content: [
      'Notas rápidas de mantenimiento',
      '',
      'Ciclo normal: 42 minutos.',
      'Limpiar filtro una vez al mes.',
      'Garantía vencida en octubre de 2023.',
    ].join('\n'),
  },
  {
    name: 'Pendientes_jardin.txt',
    mimeType: 'text/plain',
    folderName: 'Notas del súper',
    content: [
      '- Regar macetas del patio martes y viernes',
      '- Comprar tierra negra en algún momento',
      '- Revisar la manguera que gotea un poco',
    ].join('\n'),
  },
];

export const DECOY_PASSWORDS: PasswordEntryPayload[] = [
  {
    title: 'Wi-Fi visitas casa',
    username: 'Invitados_24G',
    password: 'CafeConPan2023',
    url: '',
    notes: 'Contraseña antigua del módem del pasillo.',
    category: 'personal',
    updatedAt: Date.now() - 86400000 * 42,
  },
  {
    title: 'Tienda en línea libros',
    username: 'lectura.general@correo.ejemplo',
    password: 'LibroUsado14!',
    url: 'https://ejemplo.com',
    notes: 'Sin compras recientes.',
    category: 'personal',
    updatedAt: Date.now() - 86400000 * 90,
  },
  {
    title: 'Club de ajedrez foro',
    username: 'peon_blanco',
    password: 'Tablero8x8#',
    url: '',
    notes: 'Cuenta casi sin uso.',
    category: 'social',
    updatedAt: Date.now() - 86400000 * 160,
  },
];

export function buildDecoyPdfBytes(): Uint8Array {
  const lines = [
    'Inventario de cajas de mudanza',
    '',
    'Caja 1 - Tazas y platos antiguos (estante alto)',
    'Caja 2 - Revistas viejas de cocina y catalogos',
    'Caja 3 - Cables USB repetidos y adaptadores',
    'Caja 4 - Cuadernos escolares casi en blanco',
    '',
    'Nota: revisar que se dona el proximo fin de semana.',
  ];

  const textOps = lines
    .map((line, i) => {
      const escaped = line
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
      const y = 740 - i * 24;
      const fontSize = i === 0 ? 17 : 12;
      return `BT /F1 ${fontSize} Tf 56 ${y} Td (${escaped}) Tj ET`;
    })
    .join('\n');

  const streamContent = `${textOps}\n`;
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${offsets[i].toString().padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}
