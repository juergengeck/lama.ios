#!/bin/bash

# Script to publish refinio packages to GitHub

echo "Preparing to publish refinio packages to GitHub..."

# Check if git is initialized
if [ ! -d .git ]; then
    echo "Initializing git repository..."
    git init
    git branch -M main
fi

# Add GitHub remote if not exists
if ! git remote | grep -q origin; then
    echo "Adding GitHub remote..."
    echo "Please enter the repository name (e.g., refinio-packages):"
    read REPO_NAME
    git remote add origin https://github.com/juergengeck/${REPO_NAME}.git
else
    echo "Remote 'origin' already exists"
fi

# Create .gitignore if not exists
if [ ! -f .gitignore ]; then
    echo "Creating .gitignore..."
    cat > .gitignore << EOF
node_modules/
dist/
*.log
.env
.env.local
.DS_Store
coverage/
EOF
fi

# Build packages
echo "Building packages..."
cd refinio.api && npm run build && cd ..
cd refinio.cli && npm run build && cd ..

# Add all files
echo "Adding files to git..."
git add .

# Commit
echo "Creating commit..."
git commit -m "Initial commit: Refinio API and CLI packages for ONE platform"

# Push to GitHub
echo "Pushing to GitHub..."
echo "Make sure you've created the repository on GitHub first!"
echo "Press Enter to continue or Ctrl+C to cancel..."
read

git push -u origin main

echo "Done! Your packages are now on GitHub."
echo ""
echo "Next steps:"
echo "1. Go to https://github.com/juergengeck/${REPO_NAME}"
echo "2. Add a description to your repository"
echo "3. Set up GitHub Actions for CI/CD (optional)"
echo "4. Configure npm publishing (optional)"