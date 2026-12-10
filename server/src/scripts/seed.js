import mongoose from 'mongoose';
import sharp from 'sharp';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { configuration } from '../config/env.js';
import { Book, Category, User, connect } from '../models/index.js';
import { bookService, categoryFields } from '../services/catalog.js';
import { createStorage } from '../storage/index.js';
import { names, samples } from './seed-content.js';

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const plain = value => value.replaceAll('’', "'").replaceAll('“', '"').replaceAll('”', '"');
const file = (originalname, mimetype, buffer) => ({ originalname, mimetype, buffer, size: buffer.length });

async function createSample(title, author, background, accent, sections, index) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor(author);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const heading = await doc.embedFont(StandardFonts.TimesRomanBold);
  const chapterTitles = ['Introduction', 'Consider the details', 'Putting it into practice'];
  for (const [i, section] of sections.entries()) {
    const page = doc.addPage([520, 690]);
    const ink = rgb(.14, .09, .21);
    page.drawText('PAGETURN  /  ORIGINAL DEMO EDITIONS', { x: 48, y: 635, font, size: 10, color: ink });
    page.drawText(plain(title), { x: 48, y: 585, font: heading, size: 24, color: ink, maxWidth: 424 });
    page.drawText(author, { x: 48, y: 552, font, size: 12, color: ink });
    page.drawText(chapterTitles[i], { x: 48, y: 489, font: heading, size: 19, color: ink });
    page.drawText(plain(section), { x: 48, y: 449, font, size: 14, maxWidth: 424, lineHeight: 22, color: ink });
    page.drawText('Original sample text. CC0 1.0.', { x: 48, y: 48, font, size: 10, color: ink });
    page.drawText(String(i + 1), { x: 460, y: 48, font, size: 11, color: ink });
  }
  const words = title.split(' ');
  const halfway = Math.ceil(words.length / 2);
  const lines = [words.slice(0, halfway).join(' '), words.slice(halfway).join(' ')];
  const motif = Array.from({ length: 11 }, (_, step) =>
    '<ellipse cx="200" cy="369" rx="' + (26 + step * 12) + '" ry="' + (75 + step * 3) +
    '" transform="rotate(' + (step * 13 + index * 16) + ' 200 369)" opacity="' + (0.30 + step * .045) + '"/>').join('');
  const art = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600">' +
    '<rect width="400" height="600" fill="' + background + '"/><rect x="18" y="18" width="364" height="564" fill="none" stroke="' + accent + '" opacity=".55"/>' +
    '<g fill="' + accent + '" text-anchor="middle"><text x="200" y="72" font-family="sans-serif" font-size="13" letter-spacing="4">PAGETURN EDITIONS</text>' +
    '<text x="200" y="154" font-family="serif" font-size="32">' + escape(lines[0]) + '</text><text x="200" y="195" font-family="serif" font-size="34">' + escape(lines[1]) +
    '</text><text x="200" y="540" font-family="sans-serif" font-size="17">' + escape(author) + '</text></g>' +
    '<g fill="none" stroke="' + accent + '" stroke-width="1.2">' + motif + '</g></svg>';
  const [pdf, cover] = await Promise.all([doc.save(), sharp(Buffer.from(art)).png().toBuffer()]);
  return { pdf: [file('pageturn-sample.pdf', 'application/pdf', Buffer.from(pdf))],
    cover: [file('pageturn-cover.png', 'image/png', cover)] };
}

try {
  const config = configuration();
  await connect(config.MONGODB_URI);
  const admin = await User.findOne({ role: 'admin', isActive: true });
  if (!admin) throw new Error('Run npm run admin:create before seeding.');
  for (const name of names) {
    const data = categoryFields({ name });
    if (!await Category.exists({ normalizedName: data.normalizedName })) {
      await Category.updateOne({ slug: data.slug }, { $setOnInsert: data }, { upsert: true });
    }
  }
  const books = bookService(createStorage(config));
  let inserted = 0;
  for (const [index, [title, author, name, background, accent, sections]] of samples.entries()) {
    const seedKey = 'pageturn-original-' + (index + 1);
    if (await Book.exists({ seedKey })) continue;
    const category = await Category.findOne({ normalizedName: name.toLowerCase() });
    try {
      await books.save({ seedKey, userId: admin.id,
        input: { title, author, categoryId: category.id, description: sections[0], language: 'English',
          publicationYear: 2026, featured: index < 4, allowDownload: index % 3 !== 0, status: 'published' },
        files: await createSample(title, author, background, accent, sections, index),
      });
      inserted++;
    } catch (error) {
      if (error.code !== 11000 || !await Book.exists({ seedKey })) throw error;
    }
  }
  console.log('Added ' + inserted + ' original sample titles.');
} catch (error) {
  console.error(error.message === 'Run npm run admin:create before seeding.' ? error.message : 'Seeding failed: ' + error.name + ' ' + (error.code || ''));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
