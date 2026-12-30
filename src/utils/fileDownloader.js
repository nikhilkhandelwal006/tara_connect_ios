/**
 * Universal file downloader that works seamlessly across:
 * 1. Standard Web Browsers (Chrome, Safari, Firefox, Edge, etc.)
 * 2. iOS Capacitor App (via @capacitor/filesystem + @capacitor/share native Share Sheet)
 * 3. Android Capacitor App (via window.AndroidDownloader bridge)
 */

import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const toBase64Payload = async (data, mimeType) => {
  let dataUrl = '';
  if (typeof data === 'string' && data.startsWith('data:')) {
    dataUrl = data;
  } else if (data instanceof Blob) {
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(data);
    });
  } else if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    const blob = new Blob([data], { type: mimeType });
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  const idx = dataUrl.indexOf('base64,');
  return idx !== -1 ? dataUrl.slice(idx + 7) : dataUrl;
};

const saveWithCapacitorShare = async (base64Data, fileName) => {
  const safeName = (fileName || `tara_export_${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, '_');
  const writeRes = await Filesystem.writeFile({
    path: safeName,
    data: base64Data,
    directory: Directory.Cache
  });
  await Share.share({
    title: safeName,
    url: writeRes.uri,
    dialogTitle: 'Save or Share File'
  });
};

export const saveBlobOrBuffer = async (data, fileName, mimeType = 'application/octet-stream') => {
  // iOS / Native Capacitor Share Sheet
  if (Capacitor?.isNativePlatform?.() && Capacitor.getPlatform() === 'ios') {
    try {
      const base64Only = await toBase64Payload(data, mimeType);
      await saveWithCapacitorShare(base64Only, fileName);
      return;
    } catch (err) {
      console.warn('iOS Capacitor file share failed, falling back:', err);
    }
  }

  // Android WebView bridge fallback
  if (typeof window !== 'undefined' && window.AndroidDownloader && typeof window.AndroidDownloader.downloadBase64 === 'function') {
    try {
      let base64 = '';
      if (typeof data === 'string' && data.startsWith('data:')) {
        base64 = data;
      } else {
        const rawB64 = await toBase64Payload(data, mimeType);
        base64 = `data:${mimeType};base64,${rawB64}`;
      }
      window.AndroidDownloader.downloadBase64(base64, fileName, mimeType);
      return;
    } catch (err) {
      console.warn('AndroidDownloader failed, falling back to standard download:', err);
    }
  }

  // Standard web browser fallback
  let blob = data;
  if (!(data instanceof Blob)) {
    blob = new Blob([data], { type: mimeType });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (e) {}
  }, 1200);
};

export const savePdfDoc = async (doc, fileName) => {
  if (Capacitor?.isNativePlatform?.() && Capacitor.getPlatform() === 'ios') {
    try {
      const dataUri = doc.output('datauristring');
      const idx = dataUri.indexOf('base64,');
      const base64Only = idx !== -1 ? dataUri.slice(idx + 7) : dataUri;
      await saveWithCapacitorShare(base64Only, fileName);
      return;
    } catch (err) {
      console.warn('iOS PDF share failed, falling back to doc.save:', err);
    }
  }

  if (typeof window !== 'undefined' && window.AndroidDownloader && typeof window.AndroidDownloader.downloadBase64 === 'function') {
    try {
      const dataUri = doc.output('datauristring');
      window.AndroidDownloader.downloadBase64(dataUri, fileName, 'application/pdf');
      return;
    } catch (err) {
      console.warn('AndroidDownloader PDF failed, falling back to doc.save:', err);
    }
  }
  doc.save(fileName);
};
