module.exports = {
  apps: [{
    name: 'pharma-backend',
    script: 'src/server.js',
    env: {
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://localhost:27017/Top-Pharma',
      PORT: 5000
    }
  }]
};