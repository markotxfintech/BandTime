import { supabase } from '@/lib/supabase';

export type PersonalDocumentType = 'passport' | 'personal_id' | 'musician_license';

export interface UserPersonalDocument {
  id: string;
  user_id: string;
  document_type: PersonalDocumentType;
  full_name: string | null;
  document_number: string | null;
  personal_id_number: string | null;
  address: string | null;
  issued_by: string | null;
  issued_date: string | null;
  valid_thru_date: string | null;
  photo_front_path: string | null;
  photo_back_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentShareLog {
  id: string;
  document_owner_id: string;
  shared_by_user_id: string;
  band_id: string | null;
  document_types: PersonalDocumentType[];
  export_format: string;
  recipient_note: string | null;
  created_at: string;
  shared_by?: { first_name: string; last_name: string } | null;
}

export const DOCUMENT_TYPE_LABELS: Record<PersonalDocumentType, string> = {
  passport: 'Passport',
  personal_id: 'Personal ID',
  musician_license: 'Musician license',
};

export async function fetchUserPersonalDocuments(
  targetUserId: string
): Promise<UserPersonalDocument[]> {
  const { data, error } = await supabase
    .from('user_personal_documents')
    .select('*')
    .eq('user_id', targetUserId)
    .order('document_type', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as UserPersonalDocument[];
}

export async function upsertUserPersonalDocument(params: {
  userId: string;
  documentType: PersonalDocumentType;
  fullName?: string | null;
  documentNumber?: string | null;
  personalIdNumber?: string | null;
  address?: string | null;
  issuedBy?: string | null;
  issuedDate?: string | null;
  validThruDate?: string | null;
  photoFrontPath?: string | null;
  photoBackPath?: string | null;
}): Promise<UserPersonalDocument> {
  const { data, error } = await supabase
    .from('user_personal_documents')
    .upsert(
      {
        user_id: params.userId,
        document_type: params.documentType,
        full_name: params.fullName?.trim() || null,
        document_number: params.documentNumber?.trim() || null,
        personal_id_number: params.personalIdNumber?.trim() || null,
        address: params.address?.trim() || null,
        issued_by: params.issuedBy?.trim() || null,
        issued_date: params.issuedDate?.trim() || null,
        valid_thru_date: params.validThruDate?.trim() || null,
        photo_front_path: params.photoFrontPath ?? null,
        photo_back_path: params.photoBackPath ?? null,
      },
      { onConflict: 'user_id,document_type' }
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as unknown as UserPersonalDocument;
}

export async function deleteUserPersonalDocument(documentId: string): Promise<void> {
  const { error } = await supabase
    .from('user_personal_documents')
    .delete()
    .eq('id', documentId);
  if (error) throw error;
}

export async function fetchDocumentShareLogs(
  documentOwnerId: string
): Promise<DocumentShareLog[]> {
  const { data, error } = await supabase
    .from('document_share_logs')
    .select(
      '*, shared_by:profiles!document_share_logs_shared_by_user_id_fkey(first_name, last_name)'
    )
    .eq('document_owner_id', documentOwnerId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return (data ?? []) as unknown as DocumentShareLog[];
}

export async function logDocumentShare(params: {
  documentOwnerId: string;
  sharedByUserId: string;
  bandId?: string | null;
  documentTypes: PersonalDocumentType[];
  exportFormat?: string;
  recipientNote?: string | null;
}): Promise<void> {
  const { error } = await supabase.from('document_share_logs').insert({
    document_owner_id: params.documentOwnerId,
    shared_by_user_id: params.sharedByUserId,
    band_id: params.bandId ?? null,
    document_types: params.documentTypes,
    export_format: params.exportFormat ?? 'pdf',
    recipient_note: params.recipientNote?.trim() || null,
  });
  if (error) throw error;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderField(label: string, value: string | null | undefined): string {
  return `<div class="field"><div class="field-label">${escapeHtml(label)}</div><div class="field-val">${escapeHtml(
    value?.trim() || '—'
  )}</div></div>`;
}

export function buildPersonalDocumentsPdfHtml(params: {
  ownerName: string;
  exportedByName: string;
  bandName?: string | null;
  documents: UserPersonalDocument[];
}): string {
  const generatedAt = new Date().toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const sections = params.documents
    .map((doc) => {
      const title = DOCUMENT_TYPE_LABELS[doc.document_type];
      let fieldsHtml = '';
      if (doc.document_type === 'passport') {
        fieldsHtml = [
          renderField('Name', doc.full_name),
          renderField('Passport number', doc.document_number),
          renderField('Date issued', doc.issued_date),
          renderField('Valid thru', doc.valid_thru_date),
          renderField('Issued by', doc.issued_by),
        ].join('');
      } else if (doc.document_type === 'personal_id') {
        fieldsHtml = [
          renderField('ID number', doc.document_number),
          renderField('Personal ID number', doc.personal_id_number),
          renderField('Address', doc.address),
          renderField('Valid thru', doc.valid_thru_date),
        ].join('');
      } else {
        fieldsHtml = [
          renderField('License number', doc.document_number),
          renderField('Issued by', doc.issued_by),
          renderField('Valid thru', doc.valid_thru_date),
        ].join('');
      }

      const photos: string[] = [];
      if (doc.photo_front_path) {
        const label = doc.document_type === 'personal_id' ? 'Front photo' : 'Document photo';
        photos.push(
          `<div class="photo-box"><div class="photo-caption">${label}</div><img src="${doc.photo_front_path}" /></div>`
        );
      }
      if (doc.document_type === 'personal_id' && doc.photo_back_path) {
        photos.push(
          `<div class="photo-box"><div class="photo-caption">Back photo</div><img src="${doc.photo_back_path}" /></div>`
        );
      }

      return `
        <section class="doc-card">
          <h2>${escapeHtml(title)}</h2>
          <div class="grid">${fieldsHtml}</div>
          ${photos.length > 0 ? `<div class="photos">${photos.join('')}</div>` : ''}
        </section>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #161421; padding: 28px; margin: 0; }
    header { border-bottom: 2px solid #161421; padding-bottom: 12px; margin-bottom: 20px; }
    h1 { font-size: 22px; margin: 0 0 4px 0; }
    .meta { font-size: 12px; color: #5B5478; }
    .doc-card { border: 1px solid #D2CEE3; border-radius: 12px; padding: 16px; margin-bottom: 18px; page-break-inside: avoid; }
    h2 { font-size: 16px; margin: 0 0 12px 0; color: #6F22D6; }
    .grid { display: flex; flex-wrap: wrap; gap: 10px; }
    .field { flex: 1 1 44%; background: #F7F5FC; border-radius: 8px; padding: 8px 10px; }
    .field-label { font-size: 10px; color: #5B5478; text-transform: uppercase; letter-spacing: 0.4px; }
    .field-val { font-size: 13px; font-weight: 700; margin-top: 2px; }
    .photos { display: flex; gap: 12px; margin-top: 14px; flex-wrap: wrap; }
    .photo-box { flex: 1 1 46%; }
    .photo-caption { font-size: 11px; color: #5B5478; margin-bottom: 4px; font-weight: 600; }
    .photo-box img { width: 100%; max-height: 240px; object-fit: contain; border-radius: 8px; border: 1px solid #D2CEE3; background: #161421; }
    footer { font-size: 10px; color: #5B5478; margin-top: 20px; border-top: 1px solid #EEEBF7; padding-top: 8px; }
  </style>
</head>
<body>
  <header>
    <h1>BandTime — Personal Documents</h1>
    <div class="meta">
      Member: <strong>${escapeHtml(params.ownerName)}</strong>
      ${params.bandName ? ` • Band: <strong>${escapeHtml(params.bandName)}</strong>` : ''}
      • Exported by: ${escapeHtml(params.exportedByName)} • ${escapeHtml(generatedAt)}
    </div>
  </header>
  ${sections}
  <footer>Confidential travel &amp; identification packet generated via BandTime. Export logged on backend.</footer>
</body>
</html>`;
}
