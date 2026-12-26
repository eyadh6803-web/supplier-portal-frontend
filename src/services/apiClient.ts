if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
      detail?: unknown;
      code?: string;
    };

    let errorMessage = `API Error (${response.status})`;
    if (typeof errPayload.detail === 'string') {
      errorMessage = errPayload.detail;
    } else if (Array.isArray(errPayload.detail)) {
      errorMessage = errPayload.detail
        .map((item: any) => item?.msg || JSON.stringify(item))
        .join(' | ');
    } else if (errPayload.message) {
      errorMessage = errPayload.message;
    } else if (errPayload.error) {
      errorMessage = errPayload.error;
    }

    throw new ApiClientError(errorMessage, response.status, errPayload.code);
  }
