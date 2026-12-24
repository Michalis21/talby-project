const test=require('node:test'),assert=require('node:assert/strict');
const shop=require('../src/core/shop.cjs'),{riskyName}=require('../src/core/risky-click.cjs');
test('a priced request becomes a shop search; plain finding does not',()=>{
  assert.deepEqual(shop.parseShop('Hey Talby can you please find me an affordable winter jacket for preference north face and it must be in north face.'),{op:'find',query:'winter jacket north face'});
  for(const t of ['find me a north face jacket','find me a cheap flight to Rome','find my tax file','find me cheap photos folder'])assert.equal(shop.parseShop(t),null,t);
  assert.equal(shop.searchUrl('north face jacket','GR'),'https://www.amazon.de/s?k=north%20face%20jacket&s=price-asc-rank');
});
test('“buy me this” only ever adds to the cart',()=>{
  for(const t of ['ok now buy me this jacket using my location right now and I will fill in the credit info','buy it','add this jacket to my basket'])assert.deepEqual(shop.parseShop(t),{op:'buy'},t);
  assert.equal(shop.parseShop('buy milk tomorrow'),null);
  assert.equal(shop.addButton([{name:'Buy Now'},{name:'Proceed to checkout'},{name:'Add to Cart'}]).name,'Add to Cart');
  assert.equal(shop.addButton([{name:'Buy Now'},{name:'Place your order'}]),null);
  assert.equal(riskyName('Add to Cart'),false);
  assert.equal(shop.added('Jacket Add to Cart','Added to Cart Proceed to checkout'),true);
  assert.equal(shop.added('Jacket','Jacket Please select a size'),false);
});
