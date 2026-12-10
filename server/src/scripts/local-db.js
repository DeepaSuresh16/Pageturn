import mongoose from 'mongoose';

const port = Number(process.env.LOCAL_MONGO_PORT || 27017);
const client = new mongoose.mongo.MongoClient('mongodb://127.0.0.1:' + port + '/?directConnection=true',
  { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const admin = client.db('admin');
  try {
    await admin.command({ replSetInitiate: { _id: 'pageturn', members: [{ _id: 0, host: '127.0.0.1:' + port }] } });
  } catch (error) {
    if (error.codeName !== 'AlreadyInitialized') throw error;
  }
  const hello = await admin.command({ hello: 1 });
  if (hello.setName && hello.setName !== 'pageturn') throw new Error('Unexpected replica set name');
  console.log('Replica set initialized. Allow a few seconds for primary election before starting PageTurn.');
} catch (error) {
  console.error('Local setup failed. Start mongod with --replSet pageturn on the configured loopback port.', error.codeName || '');
  process.exitCode = 1;
} finally {
  await client.close();
}
