import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PROJECT_PROPOSAL = `Project Proposal

This document outlines the scope, timeline, and deliverables for the upcoming cloud collaboration platform.

Objectives
- Build a secure multi-user document editor.
- Support real-time collaboration and role-based sharing.
- Provide version history and restore.
- Deploy on a cloud-ready architecture.

Timeline
Week 1-2: requirements and architecture
Week 3-4: authentication and document management
Week 5-6: real-time collaboration
Week 7-8: testing, security, and deployment

Deliverables
- Working web application
- API documentation
- Test suite and deployment guide`;

const PROJECT_PROPOSAL_V1 = `Project Proposal

This document outlines the scope and goals for the upcoming collaboration platform.

Goals
- Build a secure document editor.
- Support multiple users.
- Add sharing and permissions.

Timeline
- Requirements and architecture
- Authentication and documents
- Real-time collaboration
- Testing and deployment`;

const RESEARCH_NOTES = `Research Notes

Key findings from the literature review on real-time collaboration.

- CRDTs allow concurrent edits without a central lock.
- Yjs is a mature CRDT library with good editor integrations.
- WebSockets are suitable for low-latency collaboration.
- Role-based access must be enforced on the server, not just in the UI.
- Version history is important for recovery and auditing.`;

const CLOUD_MIGRATION_PLAN = `Cloud Migration Plan

Current state
- Monolithic Node.js API with PostgreSQL.

Target state
- React frontend on S3 and CloudFront.
- Node/Socket.IO API on EC2 or ECS Fargate.
- PostgreSQL on Amazon RDS.
- Redis on ElastiCache for Socket.IO scaling.
- Attachments and exports in S3 with presigned URLs.

Migration steps
1. Containerize the application.
2. Provision the VPC, subnets, and security groups.
3. Create the RDS instance and migrate the schema.
4. Deploy the API behind an Application Load Balancer.
5. Upload the frontend build to S3 and configure CloudFront.
6. Add CloudWatch logging and alarms.`;

async function upsertDocument(ownerId, title, content) {
  const existing = await prisma.document.findFirst({
    where: { ownerId, title },
  });

  if (existing) {
    return prisma.document.update({
      where: { id: existing.id },
      data: { content },
    });
  }

  return prisma.document.create({
    data: { title, content, ownerId },
  });
}

async function main() {
  console.log('Seeding database...');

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

  console.log(`Created users: ${alice.name}, ${bob.name}, ${carol.name}`);

  const proposal = await upsertDocument(alice.id, 'Project Proposal', PROJECT_PROPOSAL);
  const research = await upsertDocument(alice.id, 'Research Notes', RESEARCH_NOTES);
  const migration = await upsertDocument(alice.id, 'Cloud Migration Plan', CLOUD_MIGRATION_PLAN);

  // Demo revisions so the History drawer has content immediately.
  await prisma.documentRevision.upsert({
    where: { documentId_version: { documentId: proposal.id, version: 1 } },
    update: {
      title: 'Project Proposal',
      content: PROJECT_PROPOSAL_V1,
      createdBy: alice.id,
    },
    create: {
      documentId: proposal.id,
      version: 1,
      title: 'Project Proposal',
      content: PROJECT_PROPOSAL_V1,
      createdBy: alice.id,
    },
  });

  await prisma.documentRevision.upsert({
    where: { documentId_version: { documentId: proposal.id, version: 2 } },
    update: {
      title: 'Project Proposal',
      content: PROJECT_PROPOSAL,
      createdBy: bob.id,
    },
    create: {
      documentId: proposal.id,
      version: 2,
      title: 'Project Proposal',
      content: PROJECT_PROPOSAL,
      createdBy: bob.id,
    },
  });

  await prisma.document.update({
    where: { id: proposal.id },
    data: { revisionVersion: 2 },
  });

  // Sharing: Bob edits the proposal, Carol can only view it.
  await prisma.documentMember.upsert({
    where: { documentId_userId: { documentId: proposal.id, userId: bob.id } },
    update: { role: 'EDITOR' },
    create: { documentId: proposal.id, userId: bob.id, role: 'EDITOR' },
  });

  await prisma.documentMember.upsert({
    where: { documentId_userId: { documentId: proposal.id, userId: carol.id } },
    update: { role: 'VIEWER' },
    create: { documentId: proposal.id, userId: carol.id, role: 'VIEWER' },
  });

  // A second shared document so the dashboard looks realistic.
  await prisma.documentMember.upsert({
    where: { documentId_userId: { documentId: migration.id, userId: bob.id } },
    update: { role: 'VIEWER' },
    create: { documentId: migration.id, userId: bob.id, role: 'VIEWER' },
  });

  console.log(`Created documents: "${proposal.title}", "${research.title}", "${migration.title}"`);
  console.log(`Shared "${proposal.title}" with Bob (EDITOR) and Carol (VIEWER)`);
  console.log('');
  console.log('Seed complete. Demo credentials:');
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
