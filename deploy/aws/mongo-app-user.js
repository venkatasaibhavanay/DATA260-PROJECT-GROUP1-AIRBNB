// Runs only when initializing a fresh MongoDB data volume.
const password = process.env.MONGO_APP_PASSWORD;
if (!password) throw new Error("MONGO_APP_PASSWORD is required");
db.getSiblingDB("admin").createUser({
  user: "airbnb_app",
  pwd: password,
  roles: [{ role: "readWrite", db: "airbnb_group1" }],
});
