module.exports = {
  apps: [
    {
      name: 'pharma-backend',
      script: 'src/server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        PORT: 5000,
        MONGODB_URI: 'mongodb://localhost:27017/Top-Pharma',
      },
      error_file: 'C:\\ProgramData\\pm2\\logs\\pharma-backend-error.log',
      out_file: 'C:\\ProgramData\\pm2\\logs\\pharma-backend-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
    },
  ],
};