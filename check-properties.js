require("dotenv").config();
const mongoose = require("mongoose");

(async () => {
    const uri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL;

    if (!uri) {
        console.error("No MONGODB_URI, MONGO_URI or DATABASE_URL found in .env");
        process.exit(1);
    }

    try {
        await mongoose.connect(uri);
        const { db, host, name } = mongoose.connection;

        console.log("Cluster host :", host);
        console.log("Database     :", name);

        const properties = db.collection("properties");
        console.log("Properties   :", await properties.countDocuments());

        const latest = await properties.find().sort({ createdAt: -1 }).limit(10).toArray();

        for (const p of latest) {
            const seller = p.seller
                ? await db.collection("users").findOne(
                    { _id: p.seller },
                    { projection: { role: 1 } }
                )
                : null;

            console.log({
                id: String(p._id),
                title: p.title,
                status: p.status,
                seller: String(p.seller),
                sellerRole: seller?.role || "USER NOT FOUND",
                images: p.images?.length || 0,
                createdAt: p.createdAt
            });
        }
    } catch (error) {
        console.error("Check failed:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
})();
