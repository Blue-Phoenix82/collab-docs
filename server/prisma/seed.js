import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create demo users
  const passwordHash = await bcrypt.hash('password123', 12);

  const alice = await prisma.user.upsert({
    where: { email: 'alice@example.com' },
    update: {},
    create: {
      name: 'Alice Johnson',
      email: 'alice@example.com',
      passwordHash,
    },
  });

  const bob = await prisma.user.upsert({
    where: { email: 'bob@example.com' },
    update: {},
    create: {
      name: 'Bob Smith',
      email: 'bob@example.com',
      passwordHash,
    },
  });

  const carol = await prisma.user.upsert({
    where: { email: 'carol@example.com' },
    update: {},
    create: {
      name: 'Carol Williams',
      email: 'carol@example.com',
      passwordHash,
    },
  });

  console.log(`✅ Created users: ${alice.name}, ${bob.name}, ${carol.name}`);

  // Create demo documents for Alice
  const doc1 = await prisma.document.create({
    data: {
      title: 'Project Proposal',
      content: JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: 'Project Proposal' }],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'This document outlines the scope, timeline, and deliverables for the upcoming project.' },
            ],
          },
        ],
      }),
      ownerId: alice.id,
    },
  });

  const doc2 = await prisma.document.create({
    data: {
      title: 'Research Notes',
      content: JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: 'Research Notes' }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Key findings from the literature review...' }],
          },
        ],
      }),
      ownerId: alice.id,
    },
  });

  // Share doc1 with Bob as EDITOR
  await prisma.documentMember.create({
    data: {
      documentId: doc1.id,
      userId: bob.id,
      role: 'EDITOR',
    },
  });

  // Share doc1 with Carol as VIEWER
  await prisma.documentMember.create({
    data: {
      documentId: doc1.id,
      userId: carol.id,
      role: 'VIEWER',
    },
  });

  console.log(`✅ Created documents: "${doc1.title}", "${doc2.title}"`);
  console.log(`✅ Shared "${doc1.title}" with Bob (EDITOR) and Carol (VIEWER)`);
  console.log('');
  console.log('🎉 Seed complete! Demo credentials:');
  console.log('   alice@example.com / password123');
  console.log('   bob@example.com   / password123');
  console.log('   carol@example.com / password123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
