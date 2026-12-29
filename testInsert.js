require("dotenv").config();
const mongoose = require("mongoose");
const dns = require("dns");
dns.setServers(["1.1.1.1", "8.8.8.8"]);

const Property = require("./models/Property");

(async () => {
    try {
        console.log("MONGO_URI mili?:", Boolean(process.env.MONGO_URI));

        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 15000
        });

        console.log("Connected. Database:", mongoose.connection.name);

        const doc = await Property.create({
            title: "TEST Property E-11",
            description: "Yeh sirf database test ke liye property hai, baad mein delete kar dein.",
            propertyType: "villa",
            listingType: "sale",
            price: 10000000,
            location: { city: "Islamabad", area: "E-11/3", address: "Street 1, E-11/3" },
            bedrooms: 3,
            bathrooms: 2,
            area: { value: 10, unit: "marla" },
            amenities: ["Parking"],
            images: [{ url: "https://example.com/test.jpg", publicId: "test" }],
            seller: new mongoose.Types.ObjectId(),
            status: "approved"
        });

        console.log("SAVED! id:", doc._id.toString());
        console.log("Collection:", Property.collection.name);
    } catch (err) {
        console.error("TEST FAILED:", err.message);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
})();