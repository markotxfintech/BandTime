import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';
import {
  buildIncrementalFileName,
  classifyBandFile,
  DOCUMENT_PICKER_MIME_TYPES,
  findDuplicateBandFile,
} from '@/lib/files';
import type { BandFile } from '@/types/database';

export interface PickedLocalFile {
  uri: string;
  name: string;
  mimeType: string | null;
  sizeBytes: number | null;
}

export async function pickFromFilesApp(): Promise<PickedLocalFile | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: DOCUMENT_PICKER_MIME_TYPES,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? null,
    sizeBytes: asset.size ?? null,
  };
}

export async function pickFromPhotoLibrary(quality = 1): Promise<PickedLocalFile | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Allow photo library access to pick photos or videos.');
    return null;
  }
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    quality,
    allowsMultipleSelection: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const fallbackExt = asset.type === 'video' ? 'mov' : 'jpeg';
  const derivedName =
    asset.fileName ||
    asset.uri.split('/').pop() ||
    `media_${Date.now()}.${fallbackExt}`;

  return {
    uri: asset.uri,
    name: derivedName,
    mimeType: asset.mimeType ?? (asset.type === 'video' ? 'video/quicktime' : 'image/jpeg'),
    sizeBytes: asset.fileSize ?? null,
  };
}

export async function pickFromCamera(quality = 1): Promise<PickedLocalFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Allow camera access to take a photo.');
    return null;
  }
  const res = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const derivedName =
    asset.fileName || asset.uri.split('/').pop() || `photo_${Date.now()}.jpeg`;

  return {
    uri: asset.uri,
    name: derivedName,
    mimeType: asset.mimeType ?? 'image/jpeg',
    sizeBytes: asset.fileSize ?? null,
  };
}

/**
 * Prompts the user to either take a new photo with the Camera or choose one from the Photo Library.
 */
export function pickPhotoWithSourceChoice(): Promise<PickedLocalFile | null> {
  return new Promise((resolve) => {
    Alert.alert('Add photo', 'Choose a source', [
      {
        text: 'Take photo (Camera)',
        onPress: () => {
          void pickFromCamera().then(resolve).catch(() => resolve(null));
        },
      },
      {
        text: 'Photo library',
        onPress: () => {
          void pickFromPhotoLibrary().then(resolve).catch(() => resolve(null));
        },
      },
      {
        text: 'Cancel',
        style: 'cancel',
        onPress: () => resolve(null),
      },
    ]);
  });
}

/**
 * Validates a picked file against the 4 allowed BandTime categories and, if an existing file
 * with the same name is already in the band's database, prompts the admin to either Replace
 * the original or Save as a new incremental version (e.g. `name v2.ext`).
 */
export function resolveUploadWithDuplicateCheck(params: {
  picked: PickedLocalFile;
  existingFiles: BandFile[];
  isAdmin: boolean;
  onProceed: (resolution: {
    finalName: string;
    replaceExistingFile: BandFile | null;
    version: number;
  }) => void;
}): void {
  const classified = classifyBandFile(params.picked.name, params.picked.mimeType);
  if (!classified) {
    Alert.alert(
      'Unsupported file type',
      'Allowed formats:\n• Document: PDF, DOCX\n• Photo: JPEG, PNG, HEIC\n• Audio: MP3, WAV, FLAC\n• Video: MPEG, MP4, MOV'
    );
    return;
  }

  const duplicate = findDuplicateBandFile(params.existingFiles, params.picked.name);
  if (!duplicate) {
    params.onProceed({
      finalName: params.picked.name.trim(),
      replaceExistingFile: null,
      version: 1,
    });
    return;
  }

  const activeNames = params.existingFiles
    .filter((f) => f.approval_status !== 'rejected')
    .map((f) => f.name);
  const next = buildIncrementalFileName(params.picked.name, activeNames);

  if (params.isAdmin) {
    Alert.alert(
      'File already exists',
      `"${duplicate.name}" is already in this band's files. Would you like to replace the original file or save this as "${next.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Save as ${next.name}`,
          onPress: () =>
            params.onProceed({
              finalName: next.name,
              replaceExistingFile: null,
              version: next.version,
            }),
        },
        {
          text: 'Replace original',
          style: 'destructive',
          onPress: () =>
            params.onProceed({
              finalName: duplicate.name,
              replaceExistingFile: duplicate,
              version: (duplicate.version || 1) + 1,
            }),
        },
      ]
    );
  } else {
    // Non-admin member cannot overwrite an existing approved file — save as next version for approval
    Alert.alert(
      'File name already exists',
      `"${duplicate.name}" already exists. Your upload will be submitted for admin approval as "${next.name}".`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Upload as ${next.name}`,
          onPress: () =>
            params.onProceed({
              finalName: next.name,
              replaceExistingFile: null,
              version: next.version,
            }),
        },
      ]
    );
  }
}
