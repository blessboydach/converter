const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

const UploadFileUgu = async (filePath) => {
  try {
    const form = new FormData();
    form.append('files[]', fs.createReadStream(filePath));

    const response = await axios.post('https://uguu.se/upload.php', form, {
      headers: {
        ...form.getHeaders(),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 60000
    });

    if (response.data && response.data.files && response.data.files.length > 0) {
      return response.data.files[0];
    }
    throw new Error('Uguu upload failed: Invalid response');
  } catch (e) {
    throw new Error('Uguu upload error: ' + e.message);
  }
};

const TelegraPh = async (filePath) => {
  try {
    const form = new FormData();
    form.append('file', fs.createReadStream(filePath));

    const response = await axios.post('https://telegra.ph/upload', form, {
      headers: form.getHeaders(),
      timeout: 30000
    });

    if (response.data && response.data[0] && response.data[0].src) {
      return 'https://telegra.ph' + response.data[0].src;
    }
    throw new Error('Telegra.ph upload failed: Invalid response');
  } catch (e) {
    throw new Error('Telegra.ph upload error: ' + e.message);
  }
};

module.exports = { UploadFileUgu, TelegraPh };
