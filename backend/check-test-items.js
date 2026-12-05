import mongoose from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/Top-Pharma-dev');
const db = mongoose.connection.db;

const items = await db.collection('items').find({ 
  tradeName: { $regex: 'Test Item', $options: 'i' } 
}).toArray();

console.log('🔍 Items found:', items.length);
for (const item of items) {
  const stocks = await db.collection('stocks').find({ item: item._id }).toArray();
  const withStock = stocks.filter(s => s.quantity > 0).length;
  const emptyStock = stocks.filter(s => s.quantity <= 0).length;
  
  console.log(`\n📦 ${item.tradeName}`);
  console.log(`   ID: ${item._id}`);
  console.log(`   Total stocks: ${stocks.length} (with qty>0: ${withStock}, empty: ${emptyStock})`);
  
  stocks.forEach(s => {
    console.log(`   - batch=${s.batch} | qty=${s.quantity} | expiry=${s.expiry}`);
  });
}

await mongoose.disconnect();