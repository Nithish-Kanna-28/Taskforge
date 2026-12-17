import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, uploadStorageFileWithProgress } from '../lib/supabase.js';

const BUCKET = 'taskforge-files';
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const allowedTypesByExtension = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  gif: ['image/gif'],
  webp: ['image/webp'],
  txt: ['text/plain'],
  md: ['text/markdown', 'text/plain'],
  csv: ['text/csv', 'application/csv', 'application/vnd.ms-excel'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xls: ['application/vnd.ms-excel', 'application/x-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ppt: ['application/vnd.ms-powerpoint'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  zip: ['application/zip', 'application/x-zip-compressed'],
};

const allowedExtensions = Object.keys(allowedTypesByExtension)
  .map((extension) => `.${extension}`)
  .join(',');

function getExtension(fileName) {
  return fileName.split('.').pop()?.toLowerCase() || '';
}

function getContentType(file) {
  const allowedTypes = allowedTypesByExtension[getExtension(file.name)];
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  return allowedTypes?.[0] || 'application/octet-stream';
}

function validateFile(file) {
  if (!file) return 'Choose a file to upload.';
  if (!file.name.trim() || file.name.trim().length > 255) {
    return 'File names must be between 1 and 255 characters.';
  }
  if (file.size === 0) return 'Empty files cannot be uploaded.';
  if (file.size > MAX_FILE_SIZE) return 'Files must be 50 MB or smaller.';

  const extension = getExtension(file.name);
  const allowedTypes = allowedTypesByExtension[extension];
  if (!allowedTypes) {
    return 'This file type is not supported. Choose a PDF, image, text, CSV, Office document, or ZIP file.';
  }

  const mimeType = file.type.toLowerCase();
  if (mimeType && mimeType !== 'application/octet-stream' && !allowedTypes.includes(mimeType)) {
    return 'The selected file type does not match its file extension.';
  }

  return '';
}

function formatFileSize(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUploadDate(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getUploaderName(file, profileNames, user) {
  const profileName = profileNames.get(file.uploaded_by);
  if (profileName?.trim()) return profileName;
  if (file.uploaded_by === user.id) {
    return user.user_metadata?.full_name || 'You';
  }
  return 'Project member';
}

function isPreviewable(file) {
  const extension = getExtension(file.file_name);
  return file.content_type === 'application/pdf'
    || (file.content_type.startsWith('image/')
      && ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension));
}

function FilePreview({ file, url, onClose }) {
  if (!file || !url) return null;

  return (
    <div
      className="file-preview-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-label={`Preview ${file.file_name}`}
        aria-modal="true"
        className="file-preview-dialog"
        role="dialog"
      >
        <header className="file-preview-heading">
          <h2>{file.file_name}</h2>
          <button aria-label="Close preview" className="icon-button" onClick={onClose} type="button">
            ×
          </button>
        </header>
        {file.content_type === 'application/pdf' ? (
          <iframe title={`Preview of ${file.file_name}`} src={url} />
        ) : (
          <img alt={file.file_name} src={url} />
        )}
      </section>
    </div>
  );
}

export default function ProjectFiles({ projectId, user, viewerRole }) {
  const [files, setFiles] = useState([]);
  const [profileNames, setProfileNames] = useState(new Map());
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [fileToUpload, setFileToUpload] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [workingFileId, setWorkingFileId] = useState('');
  const fileInputRef = useRef(null);

  const loadFiles = useCallback(async () => {
    if (!supabase) {
      setLoadError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return false;
    }

    setLoading(true);
    setLoadError('');

    try {
      const { data, error } = await supabase
        .from('project_files')
        .select('id, project_id, uploaded_by, storage_path, file_name, content_type, size_bytes, created_at')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const uploaderIds = [...new Set((data || []).map((file) => file.uploaded_by))];
      let profiles = [];
      if (uploaderIds.length) {
        const { data: profileRows, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', uploaderIds);

        if (profileError) throw profileError;
        profiles = profileRows || [];
      }

      setFiles(data || []);
      setProfileNames(new Map(profiles.map((profile) => [profile.id, profile.full_name])));
      return true;
    } catch (error) {
      setLoadError(error.message || 'We could not load this project’s files.');
      return false;
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  async function uploadFile(event) {
    event.preventDefault();
    setActionError('');
    setSuccessMessage('');

    const validationError = validateFile(fileToUpload);
    if (validationError) {
      setActionError(validationError);
      return;
    }

    if (!supabase) {
      setActionError('Supabase is not configured.');
      return;
    }

    const pathName = fileToUpload.name.trim()
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/[\u0000-\u001f]/g, '_');
    const storagePath = `${projectId}/${user.id}/${crypto.randomUUID()}-${pathName}`;
    const contentType = getContentType(fileToUpload);

    setUploading(true);
    setUploadProgress(0);

    try {
      await uploadStorageFileWithProgress(
        BUCKET,
        storagePath,
        fileToUpload,
        setUploadProgress,
        contentType,
      );

      setSavingMetadata(true);
      const { error: metadataError } = await supabase.from('project_files').insert({
        project_id: projectId,
        uploaded_by: user.id,
        storage_path: storagePath,
        file_name: fileToUpload.name.trim(),
        content_type: contentType,
        size_bytes: fileToUpload.size,
      });

      if (metadataError) {
        const { error: cleanupError } = await supabase.storage
          .from(BUCKET)
          .remove([storagePath]);

        if (cleanupError) {
          throw new Error(
            `The file uploaded, but its project record could not be saved: ${metadataError.message}. `
            + `Automatic storage cleanup also failed: ${cleanupError.message}`,
          );
        }

        throw new Error(
          `The project record could not be saved: ${metadataError.message}. The uploaded object was removed.`,
        );
      }

      setFileToUpload(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccessMessage(`${fileToUpload.name} was uploaded to this project.`);
      await loadFiles();
    } catch (error) {
      setActionError(error.message || 'We could not upload this file.');
    } finally {
      setUploading(false);
      setSavingMetadata(false);
    }
  }

  async function openPreview(file) {
    setActionError('');
    setWorkingFileId(file.id);

    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(file.storage_path, 60);

      if (error) throw error;
      setSelectedFile({ file, url: data.signedUrl });
    } catch (error) {
      setActionError(error.message || 'We could not create a secure preview link.');
    } finally {
      setWorkingFileId('');
    }
  }

  async function downloadFile(file) {
    setActionError('');
    setWorkingFileId(file.id);

    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(file.storage_path, 60, { download: file.file_name });

      if (error) throw error;
      window.location.assign(data.signedUrl);
    } catch (error) {
      setActionError(error.message || 'We could not create a secure download link.');
    } finally {
      setWorkingFileId('');
    }
  }

  async function deleteFile(file) {
    const canDelete = file.uploaded_by === user.id
      || viewerRole === 'admin'
      || viewerRole === 'manager';

    if (!canDelete) {
      setActionError('Only the uploader, a project Manager, or an Admin can delete this file.');
      return;
    }

    if (!window.confirm(`Delete "${file.file_name}" from this project?`)) return;

    setActionError('');
    setSuccessMessage('');
    setWorkingFileId(file.id);

    try {
      const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .remove([file.storage_path]);

      if (storageError) throw storageError;

      const { error: metadataError } = await supabase
        .from('project_files')
        .delete()
        .eq('id', file.id)
        .eq('project_id', projectId)
        .select('id')
        .single();

      if (metadataError) {
        throw new Error(
          `The storage object was deleted, but its project record could not be removed: ${metadataError.message}`,
        );
      }

      setSuccessMessage(`${file.file_name} was deleted.`);
      await loadFiles();
    } catch (error) {
      setActionError(error.message || 'We could not delete this file.');
      await loadFiles();
    } finally {
      setWorkingFileId('');
    }
  }

  return (
    <section aria-labelledby="project-files-title" className="project-files-section">
      <div className="project-files-heading">
        <div>
          <span className="eyebrow">Shared resources</span>
          <h2 id="project-files-title">Project files</h2>
        </div>
        {!loading && <span className="project-file-count">{files.length} files</span>}
      </div>

      {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
      {successMessage && <div className="notice notice-success" role="status">{successMessage}</div>}

      <form className="project-file-upload" onSubmit={uploadFile}>
        <label className="field-label">
          Choose a file
          <input
            accept={allowedExtensions}
            disabled={uploading}
            onChange={(event) => {
              setFileToUpload(event.target.files?.[0] || null);
              setActionError('');
            }}
            ref={fileInputRef}
            type="file"
          />
          <span className="field-help">
            PDF, images, text, CSV, Office documents, or ZIP · Maximum 50 MB
          </span>
        </label>
        <button className="button button-primary" disabled={uploading || !fileToUpload} type="submit">
          {uploading ? (savingMetadata ? 'Saving details…' : `Uploading ${uploadProgress}%`) : 'Upload file'}
        </button>
        {uploading && (
          <div aria-live="polite" className="file-upload-progress">
            <progress aria-label="File upload progress" max="100" value={uploadProgress} />
            <span>{savingMetadata ? 'Recording file details…' : `${uploadProgress}% uploaded`}</span>
          </div>
        )}
      </form>

      {loadError && <div className="notice notice-error" role="alert">{loadError}</div>}

      {loading ? (
        <div className="project-files-state" role="status">Loading project files…</div>
      ) : loadError ? null : files.length === 0 ? (
        <div className="project-files-state">
          <h3>No shared files yet</h3>
          <p>Upload a project document or image so your team can access it securely.</p>
        </div>
      ) : (
        <div className="project-file-list">
          {files.map((file) => {
            const canDelete = file.uploaded_by === user.id
              || viewerRole === 'admin'
              || viewerRole === 'manager';
            const working = workingFileId === file.id;

            return (
              <article className="project-file-row" key={file.id}>
                <span aria-hidden="true" className="project-file-icon">
                  {getExtension(file.file_name).toUpperCase().slice(0, 4) || 'FILE'}
                </span>
                <div className="project-file-details">
                  <strong title={file.file_name}>{file.file_name}</strong>
                  <span>
                    {getUploaderName(file, profileNames, user)}
                    <span aria-hidden="true"> · </span>
                    {formatUploadDate(file.created_at)}
                    <span aria-hidden="true"> · </span>
                    {formatFileSize(Number(file.size_bytes))}
                  </span>
                </div>
                <div className="project-file-actions">
                  {isPreviewable(file) && (
                    <button
                      className="project-file-action"
                      disabled={working}
                      onClick={() => openPreview(file)}
                      type="button"
                    >
                      Preview
                    </button>
                  )}
                  <button
                    className="project-file-action"
                    disabled={working}
                    onClick={() => downloadFile(file)}
                    type="button"
                  >
                    {working ? 'Opening…' : 'Download'}
                  </button>
                  {canDelete && (
                    <button
                      className="project-file-action project-file-delete"
                      disabled={working}
                      onClick={() => deleteFile(file)}
                      type="button"
                    >
                      {working ? 'Working…' : 'Delete'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <FilePreview
        file={selectedFile?.file}
        onClose={() => setSelectedFile(null)}
        url={selectedFile?.url}
      />
    </section>
  );
}
