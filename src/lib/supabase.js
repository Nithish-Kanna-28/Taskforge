import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

export async function uploadStorageFileWithProgress(
  bucket,
  path,
  file,
  onProgress,
  contentType = file.type || 'application/octet-stream',
) {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured. Add the required values to your .env file.');
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error('Sign in before uploading a file.');

  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

  // XHR is used here because the Supabase Storage SDK upload method has no progress callback.
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', uploadUrl);
    request.setRequestHeader('apikey', supabaseAnonKey);
    request.setRequestHeader('Authorization', `Bearer ${data.session.access_token}`);
    request.setRequestHeader('Content-Type', contentType);
    request.setRequestHeader('x-upsert', 'false');
    request.setRequestHeader('cache-control', 'max-age=3600');

    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    request.addEventListener('load', () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }

      let response = {};
      try {
        response = JSON.parse(request.responseText || '{}');
      } catch {
        response = {};
      }
      reject(new Error(
        response.message
          || response.error_description
          || response.error
          || `Storage upload failed with status ${request.status}.`,
      ));
    });

    request.addEventListener('error', () => {
      reject(new Error('A network error interrupted the file upload. Please try again.'));
    });
    request.addEventListener('abort', () => {
      reject(new Error('The file upload was cancelled.'));
    });
    request.send(file);
  });
}
